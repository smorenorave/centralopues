export function buildSessionDates(first:string,count:number,intervalDays:number){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(first)||!Number.isInteger(count)||count<1||count>50||![0,7,14].includes(intervalDays))throw new Error('Invalid session plan');
 const origin=new Date(`${first.slice(0,10)}T12:00:00Z`);
 if(!Number.isFinite(origin.getTime())||origin.toISOString().slice(0,10)!==first.slice(0,10))throw new Error('Invalid date');
 return Array.from({length:count},(_,i)=>{if(intervalDays===0&&i>0)return '';const day=new Date(origin);day.setUTCDate(day.getUTCDate()+intervalDays*i);return `${day.toISOString().slice(0,10)}T${first.slice(11)}`;});
}
