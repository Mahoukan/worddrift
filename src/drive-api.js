// Browser OAuth only: the public client ID is not a secret. No refresh token,
// persisted bearer token, server, API key, or broad Drive permission.
export const CLIENT_ID='992993038646-oh055mesc3fb5n4vue9ivf3d1gibnunb.apps.googleusercontent.com';
export const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.appdata';
export const BACKUP_NAME='worddrift-backup-v1.json';
const GIS_URL='https://accounts.google.com/gsi/client';
const DRIVE='https://www.googleapis.com/drive/v3';
const UPLOAD='https://www.googleapis.com/upload/drive/v3';
const FIELDS='id,name,version,modifiedTime,appProperties,size';
export const MAX_BACKUP_BYTES=25*1024*1024;
let googleScript;
export const googleReady=()=>!!globalThis.google?.accounts?.oauth2?.initTokenClient;
export function prepareGoogle(){
 if(googleReady())return Promise.resolve();
 if(googleScript)return googleScript;
 googleScript=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=GIS_URL;script.async=true;
  const finish=(error)=>{clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();reject(error);}else resolve();};
  const timer=setTimeout(()=>finish(Error('Google could not load. Try again online.')),15000);
  script.onload=()=>googleReady()?finish():finish(Error('Google authorization is unavailable.'));
  script.onerror=()=>finish(Error('Google could not load. Try again online.'));
  document.head.append(script);
 }).catch(error=>{googleScript=null;throw error;});
 return googleScript;
}
// Must be called directly inside a click handler after GIS has loaded.
export function authorizeGoogle({reconnect=false,loginHint}={}){
 return new Promise((resolve,reject)=>{
  if(!googleReady()){reject(Error('Google authorization is not ready.'));return;}
  let settled=false;
  const fail=message=>{if(!settled){settled=true;reject(Error(message));}};
  const client=globalThis.google.accounts.oauth2.initTokenClient({
   client_id:CLIENT_ID,scope:DRIVE_SCOPE,include_granted_scopes:false,
   callback:response=>{
    if(settled)return;
    if(response.error||!response.access_token||!Number.isFinite(Number(response.expires_in))||Number(response.expires_in)<=0||!String(response.scope||'').split(' ').includes(DRIVE_SCOPE)){
     fail('Google Drive access was not granted. Your progress stays on this device.');return;
    }
    settled=true;resolve({accessToken:response.access_token,expiresAt:Date.now()+Number(response.expires_in)*1000});
   },
   error_callback:error=>fail(error.type==='popup_closed'?'Google sign-in cancelled.':error.type==='popup_failed_to_open'?'Google sign-in popup could not open. Allow popups and try again.':'Google authorization could not start.')
  });
  try{client.requestAccessToken({prompt:reconnect&&loginHint?'':'select_account',...(reconnect&&loginHint?{login_hint:loginHint}:{})});}catch{fail('Google authorization could not start.');}
 });
}
export class DriveError extends Error{
 constructor(status,message){super(message);this.name='DriveError';this.status=status;}
}
function messageFor(status){
 if(status===401)return 'Google Drive access expired. Reconnect to continue.';
 if(status===403)return 'Google Drive access was denied or its limit was reached. Check the Google Cloud setup and try again.';
 if(status===404)return 'That Google Drive backup is no longer available.';
 if(status===429||status>=500)return 'Google Drive is temporarily unavailable. Your local progress is safe.';
 return 'Google Drive could not complete the request. Your local progress is safe.';
}
export function createDriveAPI(fetcher=globalThis.fetch){
 async function request(token,url,options={}){
  let response;
  try{response=await fetcher(url,{...options,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(45000),headers:{Authorization:'Bearer '+token,...options.headers}});}
  catch{throw new DriveError(0,'Could not reach Google Drive. Your local progress is safe.');}
  if(!response.ok)throw new DriveError(response.status,messageFor(response.status));
  return response;
 }
 const url=(base,path,query)=>base+path+'?'+new URLSearchParams(query);
 async function account(token){
  const result=await (await request(token,url(DRIVE,'/about',{fields:'user(permissionId,emailAddress,displayName)'}))).json();
  const user=result?.user;
  if(!user?.permissionId)throw Error('Could not verify the selected Google account.');
  return {id:String(user.permissionId),email:String(user.emailAddress||''),name:String(user.displayName||'Google account')};
 }
 async function list(token){
  let page='',files=[];
  do{
   const data=await (await request(token,url(DRIVE,'/files',{spaces:'appDataFolder',q:"name = '"+BACKUP_NAME+"'",fields:'nextPageToken,files('+FIELDS+')',pageSize:'100',...(page?{pageToken:page}:{})}))).json();
   if(!Array.isArray(data.files))throw Error('Could not verify existing Google Drive backups.');
   files.push(...data.files.filter(f=>f.id&&f.version&&f.modifiedTime&&f.appProperties?.kind==='worddrift-v1'));
   page=data.nextPageToken||'';
  }while(page);
  return files.sort((a,b)=>Date.parse(b.modifiedTime)-Date.parse(a.modifiedTime)||String(a.id).localeCompare(String(b.id)));
 }
 async function read(token,file){
  if(Number(file.size)>MAX_BACKUP_BYTES)throw Error('This backup is too large to restore in the browser.');
  const response=await request(token,url(DRIVE,'/files/'+encodeURIComponent(file.id),{alt:'media'}));
  const content=await response.text();
  if(new TextEncoder().encode(content).length>MAX_BACKUP_BYTES)throw Error('This backup is too large to restore in the browser.');
  try{return JSON.parse(content);}catch{throw Error('This is not a valid Worddrift backup.');}
 }
 async function write(token,{file,slot,body,records}){
  const blob=new Blob([body],{type:'application/json'});
  if(blob.size>MAX_BACKUP_BYTES)throw Error('Your backup exceeds the 25 MB browser limit. Export a manual backup instead.');
  const metadata={name:BACKUP_NAME,mimeType:'application/json',appProperties:{kind:'worddrift-v1',slot,records:String(records)},...(!file?{parents:['appDataFolder']}:{})};
  // Request metadata and JSON media together so the first successful upload
  // creates the file in appDataFolder, rather than the visible My Drive.
  const boundary='worddrift-'+globalThis.crypto.randomUUID();
  const multipart=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary});
  const response=await request(token,url(UPLOAD,'/files'+(file?'/'+encodeURIComponent(file.id):''),{uploadType:'multipart',fields:FIELDS}),{method:file?'PATCH':'POST',headers:{'Content-Type':multipart.type},body:multipart});
  const saved=await response.json();
  if(!saved.id||!saved.version||!saved.modifiedTime||saved.appProperties?.slot!==slot)throw Error('Google Drive did not confirm the backup. Review cloud backups before retrying.');
  return saved;
 }
 return {account,list,read,write};
}
