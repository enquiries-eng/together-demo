import {sharingConfig} from './config.js';
import {restore} from './model.js?v=20261208-coordination';
export const sharingConfigured=Boolean(sharingConfig.supabaseUrl&&sharingConfig.publishableKey);

/** Server-authorised shared circles; sample data is never uploaded automatically. */
export class SharedCircle {
 constructor(){this.client=null;this.user=null;this.circle=null;this.lastSynced=null;this.generation=0;}
 async init(onAuth=()=>{}){
  if(!sharingConfigured)return;
  const url=new URL(sharingConfig.supabaseUrl);
  if(url.protocol!=='https:'||sharingConfig.publishableKey.startsWith('sb_secret_'))throw Error('Family sharing is not configured correctly.');
  if(sharingConfig.publishableKey.includes('.')){
   try{const payload=JSON.parse(atob(sharingConfig.publishableKey.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role==='service_role')throw Error('A private server key cannot be used in this app.');}catch(error){if(error.message.includes('private server'))throw error;}
  }
  const {createClient}=await import('./vendor/supabase.js');
  this.client=createClient(url.href,sharingConfig.publishableKey,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'together-auth-v1'}});
  this.client.auth.onAuthStateChange((event,session)=>{
   this.user=session?.user||null;
   if(event==='SIGNED_OUT')this.clear();
   // Do not call an Auth method from inside its own callback.
   setTimeout(()=>onAuth(event),0);
  });
  const {data,error}=await this.client.auth.getSession();if(error)throw error;this.user=data.session?.user||null;
 }
 async rpc(name,args={}){
  if(!this.client||!this.user)throw Error('Sign in to use a private circle.');
  const {data,error}=await this.client.rpc(name,args).abortSignal(AbortSignal.timeout(15000));
  if(error)throw Error(error.message||'The change could not be saved. Check your connection and try again.');
  return data;
 }
 adopt(snapshot){
  if(!snapshot?.id||!Number.isSafeInteger(snapshot.revision))throw Error('The shared circle could not be loaded.');
  snapshot.data=restore(JSON.stringify(snapshot.data));
  this.circle=snapshot;this.lastSynced=Date.now();return snapshot;
 }
 async changeCircle(name,args){
  const generation=++this.generation,user=this.user?.id;
  const snapshot=await this.rpc(name,args);
  if(generation!==this.generation||!user||this.user?.id!==user)throw Error('Your session changed. Open the circle again.');
  return this.adopt(snapshot);
 }
 async list(){return this.rpc('together_list');}
 async open(id){return this.changeCircle('together_get',{p_circle:id});}
 async create(relative,name){return this.changeCircle('together_create',{p_relative:relative,p_name:name});}
 async join(token){return this.changeCircle('together_join',{p_token:token.trim()});}
 async refresh(){
  if(!this.circle)return null;
  const id=this.circle.id,generation=this.generation;
  const next=await this.rpc('together_get',{p_circle:id});
  if(this.circle?.id!==id||this.generation!==generation)return null;
  if(next.revision<this.circle.revision)return null;
  return this.adopt(next);
 }
 async mutate(action,payload){
  if(!this.circle)throw Error('Open a circle first.');
  return this.changeCircle('together_mutate',{p_circle:this.circle.id,p_revision:this.circle.revision,p_action:action,p_payload:payload});
 }
 async invite(member){return this.rpc('together_invite',{p_circle:this.circle.id,p_member:member});}
 async revoke(member){return this.changeCircle('together_revoke',{p_circle:this.circle.id,p_member:member});}
 clear(){this.generation++;this.circle=null;this.lastSynced=null;}
 async signIn(email,password){const {error}=await this.client.auth.signInWithPassword({email,password});if(error)throw error;}
 async signUp(email,password){const {data,error}=await this.client.auth.signUp({email,password,options:{emailRedirectTo:new URL('.',location.href).href}});if(error)throw error;return !!data.session;}
 async resetPassword(email){const {error}=await this.client.auth.resetPasswordForEmail(email,{redirectTo:new URL('.',location.href).href});if(error)throw error;}
 async changePassword(password){const {error}=await this.client.auth.updateUser({password});if(error)throw error;}
 async signOut(){const {error}=await this.client.auth.signOut({scope:'local'});if(error)throw error;this.user=null;this.clear();}
}
