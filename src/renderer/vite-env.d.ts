/// <reference types="vite/client" />
declare global { interface Window { api: { bootstrap:()=>Promise<any>; saveSale:(v:any)=>Promise<any>; deleteSale:(id:number)=>Promise<any>; report:(a:string,b:string)=>Promise<any[]>; addCategory:(n:string)=>Promise<any[]>; addSupplier:(n:string)=>Promise<any[]>; backup:()=>Promise<boolean> } } }
export {};
