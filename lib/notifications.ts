/** Optional transactional email via Resend. Missing credentials never block an order. */
export async function sendTransactionalEmail(to:string,subject:string,html:string){
 const key=process.env.RESEND_API_KEY,from=process.env.EMAIL_FROM;
 if(!key||!from||!to)return {sent:false,reason:'email_not_configured'};
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({from,to,subject,html})});
 if(!response.ok){const body=await response.text();console.error('Email provider error',response.status,body);return {sent:false,reason:'provider_error'}}
 return {sent:true};
}
