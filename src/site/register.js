(() => {
  const form = document.querySelector('#team-registration');
  const status = document.querySelector('#submit-status');
  const submit = document.querySelector('#submit-registration');
  const coursework = document.querySelector('#coursework');
  const courseLink = form.elements.namedItem('公益课程团队作品链接');
  submit.disabled=false;
  let requestId=crypto.randomUUID(), busy=false, successful=false, attemptedPayload=null;
  function toggleCourse() {
    const yes=form.elements.namedItem('参与过公益课程').value==='参与过';
    coursework.hidden=!yes; courseLink.required=yes; courseLink.disabled=!yes;
  }
  form.addEventListener('change',toggleCourse); toggleCourse();
  form.addEventListener('submit',async event => {
    event.preventDefault(); if(busy || successful || !form.reportValidity()) return;
    const values=new FormData(form), fields={};
    for(const [key,value] of values) if(!['consent','website'].includes(key)) fields[key]=value;
    const payload=JSON.stringify(fields);
    if(attemptedPayload && attemptedPayload!==payload) {
      status.textContent='上次提交结果尚未确认。请恢复上次内容重试，或联系主办方核对，避免重复报名。'; status.focus(); return;
    }
    busy=true; submit.disabled=true; submit.textContent='正在提交…'; status.textContent='正在保存报名信息，请勿关闭页面。';
    attemptedPayload=payload;
    try {
      const response=await fetch('/api/hackathon-registration',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,fields,consent:values.get('consent')==='on',website:values.get('website')||''}),signal:AbortSignal.timeout(65000)});
      const result=await response.json();
      if(!response.ok || !result.ok) {
        if(response.status>=400 && response.status<500) attemptedPayload=null;
        throw new Error(result.error || '暂时无法确认提交结果，请保留本页重试。');
      }
      successful=true; form.hidden=true;
      const success=document.querySelector('#registration-success'); success.hidden=false;
      document.querySelector('#receipt').textContent=result.receipt;
      success.focus();
    } catch(error) {
      status.textContent=error.name==='TimeoutError'?'提交结果暂未确认。请保留本页，点击重试；不要重复填写另一份报名。':error.message;
      status.focus(); submit.disabled=false; submit.textContent='重试提交';
    } finally {busy=false;}
  });
  window.addEventListener('beforeunload',event=>{if(busy){event.preventDefault();event.returnValue='';}});
})();
