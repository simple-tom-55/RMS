let csrf;
export async function api(path, data) {
  const response = await fetch(path, {
    method: data ? 'POST' : 'GET',
    credentials: 'same-origin', cache: 'no-store',
    headers: data ? { 'Content-Type':'application/json', 'X-CSRF-Token':csrf || '' } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const result=await response.json();
  if (!response.ok) {
    if(response.status===401 && path!=='/api/login') window.dispatchEvent(new Event('session-expired'));
    throw Error(result.error || 'The server could not process that request.');
  }
  if(result.csrf) csrf=result.csrf;
  return result;
}
export async function workspace() {
  const {user}=await api('/api/session');
  if(!user) return {user:null};
  return {user,...await api('/api/workspace')};
}
export async function writeAction(action,{state}) {
  return (await api('/api/actions',{action,version:state.version})).state;
}
