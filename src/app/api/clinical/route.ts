import { withAuthorization } from "@/lib/authorization";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { apiError, AppError } from "@/lib/errors";
import { clinicalAudit, clinicalPermission, digest, evidenceMac, seal, unseal, verifyStoredSignature } from "@/lib/clinical-security";
import { appointmentDocuments, finishProcedure } from "@/lib/consents";
import { lockSchedule, scheduleTransaction, transitionAppointment } from "@/lib/appointments";
import { bondDocuments } from "@/lib/bond-documents";
import { saveServiceDocuments } from "@/lib/service-documents";

const id = z.string().min(1).max(191);
const requirementSchema = z.object({ templateId: id, versionId: id, requiresSignature: z.boolean(), signatureLevel: z.enum(["SIMPLE", "ADVANCED", "QUALIFIED"]), everySession: z.boolean(), validDays: z.number().int().min(1).max(3650).nullable() });
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("REQUIREMENTS"), productId: id, requirements: z.array(requirementSchema).max(20) }),
  z.object({ action: z.literal("ACTIVE"), templateId: id, active: z.boolean() }),
  z.object({ action: z.literal("ACCESS"), userId: id, canRead: z.boolean(), canWrite: z.boolean(), canSign: z.boolean(), canDownload: z.boolean() }),
  z.object({ action: z.literal("PROFILE"), customerId: id, revision: z.number().int().min(0), antecedents: z.string().max(10000), allergies: z.string().max(10000), contraindications: z.string().max(10000), observations: z.string().max(10000) }),
  z.object({ action: z.literal("START"), appointmentId: id, itemId: id }),
  z.object({ action: z.literal("FINISH"), appointmentId: id, itemId: id, notes: z.string().max(10000) }),
  z.object({ action: z.literal("REVOKE"), signatureId: id, reason: z.string().trim().min(5).max(1000) }),
  z.object({ action: z.literal("SIGN"), appointmentId: id, itemId: id, requirementId: id, versionId: id, clinicalRevision: z.number().int(), signerName: z.string().trim().min(3).max(150), identityChecked: z.literal(true), understood: z.literal(true), signaturePng: z.string().max(300000).optional(), challenge: z.string().max(2000), challengeMac: z.string().length(64) }),
]);
function admin(role: string) { if (role !== "ADMIN") throw new AppError("Solo administración puede configurar documentos y permisos.", 403); }
const privateHeaders = { "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" };

async function handleGET(request: NextRequest) {
  try {
    const session = await requireSession(), q = request.nextUrl.searchParams, businessId = session.businessId;
    if (q.get("view") === "access") {
      const access = await db.clinicalAccess.findUnique({ where: { userId_businessId: { userId: session.userId, businessId } } });
      return NextResponse.json({ canRead: access?.canRead ?? false, canWrite: access?.canWrite ?? false, canSign: access?.canSign ?? false, canDownload: access?.canDownload ?? false }, { headers: privateHeaders });
    }
    if (q.get("view") === "bank") {
      admin(session.role);
      const [templates, services, users, access] = await Promise.all([
        db.documentTemplate.findMany({ where: { businessId }, include: { versions: { select: { id: true, number: true, createdAt: true, sha256: true }, orderBy: { number: "desc" } } }, orderBy: { name: "asc" } }),
        db.product.findMany({ where: { businessId, type: "SERVICE", active: true }, select: { id: true, name: true, documentRequirements: true } }),
        db.user.findMany({ where: { businessId, active: true }, select: { id: true, name: true } }), db.clinicalAccess.findMany({ where: { businessId } }),
      ]);
      return NextResponse.json({ templates, services, users, access }, { headers: privateHeaders });
    }
    if (q.get("versionId")) {
      // Only administrators manage templates; clinical staff see templates needed by an appointment.
      if (session.role !== "ADMIN") await clinicalPermission(session, "canSign");
      const v = await db.documentVersion.findFirst({ where: { businessId, id: q.get("versionId")! } });
      if (!v) throw new AppError("Documento no encontrado.", 404);
      await clinicalAudit(db, session, "TEMPLATE_READ", v.id);
      return new NextResponse(new Uint8Array(unseal(v.encryptedPdf, businessId)), { headers: { ...privateHeaders, "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="plantilla.pdf"', "Content-Security-Policy": "sandbox" } });
    }
    if (q.get("signatureId")) {
      await clinicalPermission(session, q.get("download") === "true" ? "canDownload" : "canRead");
      const s = await db.consentSignature.findFirst({ where: { businessId, id: q.get("signatureId")! } });
      if (!s) throw new AppError("Firma no encontrada.", 404);
      const pdf = unseal(s.encryptedPdf, businessId), evidence = unseal(s.encryptedEvidence, businessId).toString();
      const valid = verifyStoredSignature(s);
      await clinicalAudit(db, session, q.get("verify") ? "SIGNATURE_VERIFIED" : "SIGNED_DOCUMENT_READ", s.id);
      if (q.get("verify")) return NextResponse.json({ integrityValid: valid, signatureLevel: s.signatureLevel, signedAt: s.signedAt, revokedAt: s.revokedAt, sha256: s.sha256, evidence: JSON.parse(evidence), verification: "Integridad del archivo y evidencias del servidor. No es validación de certificado cualificado." }, { headers: privateHeaders });
      if (!valid) throw new AppError("No se puede verificar la integridad del documento.", 409);
      return new NextResponse(new Uint8Array(pdf), { headers: { ...privateHeaders, "Content-Type": "application/pdf", "Content-Disposition": `${q.get("download") === "true" ? "attachment" : "inline"}; filename="consentimiento-${s.id}.pdf"`, "Content-Security-Policy": "sandbox" } });
    }
    await clinicalPermission(session, "canRead");
    if (q.get("appointmentId")) {
      const state = await appointmentDocuments(db, businessId, q.get("appointmentId")!);
      const challenge = JSON.stringify({ businessId, userId: session.userId, appointmentId: state.appointment.id, revision: state.clinicalRevision, issuedAt: Date.now(), nonce: randomUUID() });
      await clinicalAudit(db, session, "APPOINTMENT_DOCUMENTS_READ", state.appointment.id);
      return NextResponse.json({ ...state, challenge, challengeMac: evidenceMac(challenge) }, { headers: privateHeaders });
    }
    const customerId = id.parse(q.get("customerId"));
    const pageNumber = z.coerce.number().int().min(0).max(100000).parse(q.get("page") ?? 0);
    const customer = await db.customer.findFirst({ where: { businessId, id: customerId }, select: { id: true, name: true, phone: true, email: true, document: true } });
    if (!customer) throw new AppError("Cliente no encontrado.", 404);
    const [profile, signatures, procedures] = await Promise.all([
      db.clinicalProfile.findUnique({ where: { customerId_businessId: { customerId, businessId } } }),
      db.consentSignature.findMany({ where: { businessId, customerId }, select: { id: true, signedAt: true, expiresAt: true, revokedAt: true, signatureLevel: true, appointmentId: true, bondLineId: true, version: { select: { number: true, template: { select: { name: true, category: true } } } }, product: { select: { name: true } }, professional: { select: { name: true } } }, orderBy: [{ signedAt: "desc" }, {id:"desc"}], skip:pageNumber*50,take: 50 }),
      db.procedureRecord.findMany({ where: { businessId, customerId }, include: { product: { select: { name: true } }, professional: { select: { name: true } }, uses: { select: { signatureId: true } } }, orderBy: [{ startedAt: "desc" },{id:"desc"}],skip:pageNumber*50, take: 50 }),
    ]);
    await clinicalAudit(db, session, "CUSTOMER_CLINICAL_READ", customerId);
    const bonds = await bondDocuments(db, businessId, customerId);
    const contractedCount = await db.saleItem.count({where:{businessId,sale:{customerId,status:"COMPLETED"},OR:[{itemType:"SERVICE"},{itemType:null,product:{type:"SERVICE"}}]}});
    const totalPages = Math.max(1,Math.ceil(Math.max(contractedCount,await db.consentSignature.count({where:{businessId,customerId}}),await db.procedureRecord.count({where:{businessId,customerId}}))/50));
    const contractedServices = await db.saleItem.findMany({where:{businessId,sale:{customerId,status:"COMPLETED"},OR:[{itemType:"SERVICE"},{itemType:null,product:{type:"SERVICE"}}]},select:{id:true,productName:true,quantity:true,sale:{select:{number:true,soldAt:true}}},orderBy:{sale:{soldAt:"desc"}},skip:pageNumber*50,take:50});
    const appointments = await db.appointment.findMany({ where: { businessId, customerId, status: { in: ["SCHEDULED", "IN_PROGRESS", "PAUSED"] } }, select: { id: true }, take: 100 });
    const pending = (await Promise.all(appointments.map(a => appointmentDocuments(db, businessId, a.id)))).flatMap(a => a.items.flatMap(i => i.documents.filter(d => d.status !== "SIGNED").map(d => ({ ...d, appointmentId: a.appointment.id, service: i.name }))));
    return NextResponse.json({ customer, contractedServices, totalPages, bonds, pending, profile: profile ? { ...JSON.parse(unseal(profile.encryptedData, businessId).toString()), revision: profile.revision } : { revision: 0, antecedents: "", allergies: "", contraindications: "", observations: "" }, signatures, procedures: procedures.map(({ encryptedNotes, ...p }) => ({ ...p, notes: encryptedNotes ? unseal(encryptedNotes, businessId).toString() : "" })) }, { headers: privateHeaders });
  } catch (e) { return apiError(e); }
}

async function handlePOST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== request.headers.get("host")) throw new AppError("Origen no permitido.", 403);
    const session = await requireSession(), businessId = session.businessId;
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      admin(session.role);
      if (Number(request.headers.get("content-length")) > 12_000_000) throw new AppError("PDF demasiado grande (máximo 10 MB).", 413);
      const form = await request.formData(), file = form.get("file");
      if (!(file instanceof File) || file.size > 10_000_000 || file.size < 5) throw new AppError("Selecciona un PDF de hasta 10 MB.", 422);
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new AppError("El archivo no es PDF.", 422);
      // Rebuild pages, dropping document-level scripts, actions and attachments.
      const source = await PDFDocument.load(bytes), clean = await PDFDocument.create();
      clean.setCreationDate(new Date(0)); clean.setModificationDate(new Date(0));
      if (!source.getPageCount() || source.getPageCount() > 100) throw new AppError("El PDF debe contener entre 1 y 100 páginas.", 422);
      for (const page of await clean.copyPages(source, source.getPageIndices())) { page.node.delete((await import("pdf-lib")).PDFName.of("Annots")); clean.addPage(page); }
      const pdf = Buffer.from(await clean.save());
      const result = await scheduleTransaction(async tx => {
        await lockSchedule(tx, businessId);
        const templateId = form.get("templateId")?.toString();
        const template = templateId ? await tx.documentTemplate.findFirst({ where: { businessId, id: templateId } }) : await tx.documentTemplate.create({ data: { businessId, name: z.string().trim().min(2).max(150).parse(form.get("name")), category: z.enum(["TREATMENT", "PHOTO", "ASSESSMENT", "PRIVACY"]).parse(form.get("category")) } });
        if (!template) throw new AppError("Plantilla no encontrada.", 404);
        const last = await tx.documentVersion.findFirst({ where: { businessId, templateId: template.id }, orderBy: { number: "desc" } });
        if (last?.sha256 === digest(pdf)) return { id: last.id, reused: true };
        const version = await tx.documentVersion.create({ data: { businessId, templateId: template.id, number: (last?.number ?? 0) + 1, sha256: digest(pdf), encryptedPdf: seal(pdf, businessId) } });
        // Publishing a version renews requirements, never mutates historical signatures.
        await tx.serviceDocumentRequirement.updateMany({ where: { businessId, templateId: template.id }, data: { versionId: version.id } });
        await clinicalAudit(tx, session, "TEMPLATE_VERSION_PUBLISHED", version.id);
        return { id: version.id };
      });
      return NextResponse.json(result);
    }
    const input = command.parse(await request.json());
    if (input.action === "START") {
      const appointment = await db.appointment.findFirstOrThrow({ where: { businessId, id: input.appointmentId } });
      return NextResponse.json(await transitionAppointment(session, appointment.id, "IN_PROGRESS", appointment.version, input.itemId));
    }
    const result = await scheduleTransaction(async tx => {
      await lockSchedule(tx, businessId);
      if (input.action === "ACCESS") {
        admin(session.role);
        if (!await tx.user.findFirst({ where: { businessId, id: input.userId, active: true } })) throw new AppError("Usuario no encontrado.", 404);
        const permissions = { userId: input.userId, canRead: input.canRead, canWrite: input.canWrite, canSign: input.canSign, canDownload: input.canDownload };
        await tx.clinicalAccess.upsert({ where: { userId_businessId: { userId: input.userId, businessId } }, create: { businessId, ...permissions }, update: permissions });
        await clinicalAudit(tx, session, "CLINICAL_ACCESS_CHANGED", input.userId);
      } else if (input.action === "ACTIVE") {
        admin(session.role);
        await tx.documentTemplate.updateMany({ where: { businessId, id: input.templateId }, data: { active: input.active } });
        await clinicalAudit(tx, session, "TEMPLATE_ACTIVE_CHANGED", input.templateId);
      } else if (input.action === "REQUIREMENTS") {
        await saveServiceDocuments(tx, session, input.productId, input.requirements);
      } else if (input.action === "PROFILE") {
        await clinicalPermission(session, "canWrite", tx);
        if (!await tx.customer.findFirst({ where: { businessId, id: input.customerId } })) throw new AppError("Cliente no encontrado.", 404);
        const existing = await tx.clinicalProfile.findUnique({ where: { customerId_businessId: { customerId: input.customerId, businessId } } });
        if ((existing?.revision ?? 0) !== input.revision) throw new AppError("La ficha cambió. Recarga antes de guardar.", 409);
        const customerId = input.customerId;
        const data = { antecedents: input.antecedents, allergies: input.allergies, contraindications: input.contraindications, observations: input.observations };
        if (existing && unseal(existing.encryptedData, businessId).toString() === JSON.stringify(data)) return { ok: true };
        if (existing) await tx.auditLog.create({ data: { businessId, userId: session.userId, entity: "CLINICAL", entityId: customerId, action: "CLINICAL_PROFILE_PREVIOUS_VERSION", summary: "CLINICAL_PROFILE_PREVIOUS_VERSION", dataJson: JSON.stringify({ revision: existing.revision, encryptedData: Buffer.from(existing.encryptedData).toString("base64") }) } });
        await tx.clinicalProfile.upsert({ where: { customerId_businessId: { customerId, businessId } }, create: { businessId, customerId, encryptedData: seal(JSON.stringify(data), businessId) }, update: { encryptedData: seal(JSON.stringify(data), businessId), revision: { increment: 1 } } });
        await clinicalAudit(tx, session, "CLINICAL_PROFILE_REVISED", customerId);
      } else if (input.action === "FINISH") {
        await finishProcedure(tx, session, input.appointmentId, input.itemId, input.notes);
      } else if (input.action === "REVOKE") {
        await clinicalPermission(session, "canSign", tx);
        await tx.consentSignature.updateMany({ where: { businessId, id: input.signatureId, revokedAt: null }, data: { revokedAt: new Date() } });
        // Reason is sensitive: keep encrypted, out of general audit summaries.
        await tx.auditLog.create({ data: { businessId, userId: session.userId, entity: "CLINICAL", entityId: input.signatureId, action: "CONSENT_REVOKED", summary: "CONSENT_REVOKED", dataJson: JSON.stringify({ encryptedReason: seal(input.reason, businessId).toString("base64") }) } });
      } else if (input.action === "SIGN") {
        await clinicalPermission(session, "canSign", tx);
        if (evidenceMac(input.challenge) !== input.challengeMac) throw new AppError("Sesión de firma inválida.", 409);
        const challenge = JSON.parse(input.challenge);
        if (challenge.businessId !== businessId || challenge.userId !== session.userId || challenge.appointmentId !== input.appointmentId || challenge.revision !== input.clinicalRevision || Date.now() - challenge.issuedAt > 30 * 60000) throw new AppError("La revisión ha caducado. Vuelve a abrir los documentos.", 409);
        const state = await appointmentDocuments(tx, businessId, input.appointmentId), item = state.items.find(i => i.id === input.itemId), document = item?.documents.find(d => d.requirementId === input.requirementId);
        if (!item || !document || !document.active || document.versionId !== input.versionId || state.clinicalRevision !== input.clinicalRevision) throw new AppError("Los requisitos cambiaron. Revisa nuevamente el documento.", 409);
        if (!["SCHEDULED", "PAUSED", "IN_PROGRESS"].includes(state.appointment.status)) throw new AppError("La cita ya está cerrada.", 409);
        if (document.status === "SIGNED") return { id: document.signatureId };
        if (!["SIMPLE", "ACKNOWLEDGEMENT"].includes(document.signatureLevel)) throw new AppError("Este documento requiere un proveedor de firma avanzada/cualificada. No se admite firma táctil.", 422);
        const version = await tx.documentVersion.findFirstOrThrow({ where: { businessId, id: document.versionId } });
        const requirement = await tx.serviceDocumentRequirement.findFirstOrThrow({ where: { businessId, id: document.requirementId } });
        const customer = await tx.customer.findFirstOrThrow({ where: { businessId, id: state.appointment.customerId } });
        if (customer.name.trim().toLocaleLowerCase() !== input.signerName.trim().toLocaleLowerCase()) throw new AppError("El nombre del firmante debe coincidir con el cliente. La representación requiere un flujo específico.", 422);
        const signatureId = randomUUID(), now = new Date();
        const expiresAt = requirement.validDays ? new Date(now.getTime() + requirement.validDays * 86400000) : null;
        let signatureImage: Buffer | null = null;
        if (document.requiresSignature) {
          if (!input.signaturePng?.startsWith("data:image/png;base64,")) throw new AppError("Falta la firma.", 422);
          const image = sharp(Buffer.from(input.signaturePng.split(",")[1], "base64"), { limitInputPixels: 2_000_000 });
          const metadata = await image.metadata();
          if (metadata.format !== "png" || !metadata.width || metadata.width > 2000 || !metadata.height || metadata.height > 1000) throw new AppError("Firma inválida.", 422);
          const pixels = await image.clone().flatten({background:'#ffffff'}).greyscale().raw().toBuffer();
          if (pixels.filter(v=>v<180).length < 30) throw new AppError("Dibuja una firma antes de confirmar.", 422);
          signatureImage = await image.png().toBuffer();
        }
        const evidence = JSON.stringify({ signatureId, businessId, customerId: customer.id, signerName: input.signerName, professionalId: session.userId, appointmentId: input.appointmentId, itemId: item.id, productId: item.productId, bondLineId: item.bondLineId, versionId: version.id, sourceSha256: version.sha256, clinicalRevision: state.clinicalRevision, signedAt: now.toISOString(), expiresAt: expiresAt?.toISOString() ?? null, signatureLevel: document.signatureLevel, identityCheckedByProfessional: true, readAndUnderstood: true, challengeNonce: challenge.nonce, signatureImageSha256: input.signaturePng ? digest(input.signaturePng) : null });
        const pdf = await PDFDocument.load(unseal(version.encryptedPdf, businessId));
        const font = await pdf.embedFont(StandardFonts.Helvetica), page = pdf.addPage([595, 842]);
        const lines = ["Evidencias de consentimiento", `ID: ${signatureId}`, `Firmante: ${input.signerName}`, `Fecha UTC: ${now.toISOString()}`, `Nivel: ${document.signatureLevel}`, `Version: ${version.number}`, `Profesional: ${session.name}`, "El cliente confirma lectura y comprension.", "Identidad comprobada presencialmente por el profesional.", "Firma simple: no es firma avanzada ni cualificada.", `SHA-256 original:`, version.sha256];
        lines.forEach((line, index) => page.drawText(line.normalize("NFKD").replace(/[^\x20-\x7E]/g, ""), { x: 40, y: 790 - index * 25, size: 10, font }));
        if (signatureImage) {
          const image = await pdf.embedPng(signatureImage);
          page.drawImage(image, { x: 40, y: 300, width: 300, height: 120 });
        }
        await pdf.attach(Buffer.from(evidence), "evidencias.json", { mimeType: "application/json", description: "Evidencias de firma" });
        const signedPdf = Buffer.from(await pdf.save());
        await tx.consentSignature.create({ data: { id: signatureId, businessId, customerId: customer.id, productId: item.productId, appointmentId: input.appointmentId, appointmentItemId: item.id, bondLineId: item.bondLineId, professionalId: session.userId, versionId: version.id, clinicalRevision: state.clinicalRevision, signatureLevel: document.signatureLevel, signedAt: now, expiresAt, encryptedEvidence: seal(evidence, businessId), encryptedPdf: seal(signedPdf, businessId), sha256: digest(signedPdf), evidenceMac: evidenceMac(evidence) } });
        await clinicalAudit(tx, session, "CONSENT_SIGNED", signatureId);
        return { id: signatureId };
      }
      return { ok: true };
    });
    return NextResponse.json(result);
  } catch (e) { return apiError(e); }
}

export const GET = withAuthorization("/api/clinical", "GET", handleGET);
export const POST = withAuthorization("/api/clinical", "POST", handlePOST);
