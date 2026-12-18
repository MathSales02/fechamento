import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';

let db: Database.Database;
function initDb() {
  const dir = app.getPath('userData'); fs.mkdirSync(dir, { recursive: true });
  db = new Database(path.join(dir, 'fechamento-vendas.sqlite'));
  db.pragma('journal_mode = WAL');
  db.exec(`CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY, sale_date TEXT NOT NULL, product TEXT NOT NULL, supplier_id INTEGER NOT NULL, category_id INTEGER NOT NULL, quantity REAL NOT NULL, unit_price INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(supplier_id) REFERENCES suppliers(id), FOREIGN KEY(category_id) REFERENCES categories(id));`);
  const count = db.prepare('SELECT COUNT(*) n FROM suppliers').get() as {n:number};
  if (!count.n) db.prepare('INSERT INTO suppliers(name) VALUES (?), (?), (?)').run('Tchu (Dono)', 'João (Acesso Suplementos)', 'Skull (Skull Suplementos)');
  const cats = ['Proteínas','Creatinas','Pré-treinos','Aminoácidos','Vitaminas e minerais','Termogênicos','Acessórios','Outros'];
  const insert = db.prepare('INSERT OR IGNORE INTO categories(name) VALUES (?)'); cats.forEach(c=>insert.run(c));
}
function rows(sql:string,...args:any[]) { return db.prepare(sql).all(...args); }
function registerIpc() {
  ipcMain.handle('bootstrap',()=>({ suppliers: rows('SELECT * FROM suppliers ORDER BY name'), categories: rows('SELECT * FROM categories ORDER BY name'), sales: rows(`SELECT s.*, p.name supplier_name, c.name category_name, (s.quantity*s.unit_price-s.discount) net FROM sales s JOIN suppliers p ON p.id=s.supplier_id JOIN categories c ON c.id=s.category_id ORDER BY sale_date DESC, s.id DESC LIMIT 500`) }));
  ipcMain.handle('save-sale',(_,v)=>{ const gross=Math.round(Number(v.quantity)*Number(v.unitPrice)*100); const discount=Math.round(Number(v.discount||0)*100); if(!v.product?.trim()||!(Number(v.quantity)>0)||!(Number(v.unitPrice)>=0)||discount>gross||discount<0) throw new Error('Confira produto, quantidade, preço e desconto.'); const info=db.prepare('INSERT INTO sales(sale_date,product,supplier_id,category_id,quantity,unit_price,discount,notes) VALUES(?,?,?,?,?,?,?,?)').run(v.date,v.product.trim(),v.supplierId,v.categoryId,Number(v.quantity),Math.round(Number(v.unitPrice)*100),discount,v.notes||''); return {id:info.lastInsertRowid}; });
  ipcMain.handle('delete-sale',(_,id)=>db.prepare('DELETE FROM sales WHERE id=?').run(id));
  ipcMain.handle('add-category',(_,name)=>{ if(name?.trim()) db.prepare('INSERT OR IGNORE INTO categories(name) VALUES (?)').run(name.trim()); return rows('SELECT * FROM categories ORDER BY name'); });
  ipcMain.handle('add-supplier',(_,name)=>{ if(name?.trim()) db.prepare('INSERT OR IGNORE INTO suppliers(name) VALUES (?)').run(name.trim()); return rows('SELECT * FROM suppliers ORDER BY name'); });
  ipcMain.handle('report',(_,start,end)=>rows(`SELECT s.*, p.name supplier_name, c.name category_name, (s.quantity*s.unit_price-s.discount) net FROM sales s JOIN suppliers p ON p.id=s.supplier_id JOIN categories c ON c.id=s.category_id WHERE sale_date BETWEEN ? AND ? ORDER BY p.name,c.name,s.product`,start,end));
  ipcMain.handle('backup',async()=>{ const {filePath}=await dialog.showSaveDialog({defaultPath:`backup-fechamento-${new Date().toISOString().slice(0,10)}.sqlite`,filters:[{name:'Banco SQLite',extensions:['sqlite']}]}); if(filePath) { db.pragma('wal_checkpoint(FULL)'); fs.copyFileSync(path.join(app.getPath('userData'),'fechamento-vendas.sqlite'),filePath); return true; } return false; });
}
function createWindow(){ const win=new BrowserWindow({width:1280,height:850,minWidth:980,minHeight:680,backgroundColor:'#101114',webPreferences:{preload:path.join(__dirname,'../preload/preload.js'),contextIsolation:true,nodeIntegration:false}}); if(!app.isPackaged) win.loadURL('http://localhost:5173'); else win.loadFile(path.join(__dirname,'../../dist/index.html')); }
app.whenReady().then(()=>{initDb();registerIpc();createWindow();app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
