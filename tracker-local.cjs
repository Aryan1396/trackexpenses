// Tracker local QA • Place next to App.tsx. Node 24. No git operations that change files.
if(process.argv[2]!=='--regressions'){
 const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process')
 process.chdir(__dirname)
 if(!fs.existsSync('App.tsx')||Number(process.versions.node.split('.')[0])<24)throw Error('Place this file beside App.tsx and use Node 24 or newer.')
 const log='tracker-qa-'+Date.now()+'.log'
 let failed=false
 function write(s){fs.appendFileSync(log,s+'\n');console.log(s)}
 function check(title,args){
   write('\n--- '+title+' ---')
   const r=spawnSync(process.execPath,args,{encoding:'utf8',maxBuffer:32000000,env:{...process.env,CI:'1',EXPO_OFFLINE:'1'}})
   const output=(r.stdout||'')+'\n'+(r.stderr||'')
   fs.appendFileSync(log,output)
   if(r.error)write(String(r.error))
   console.log(output.split('\n').filter(x=>/^(PASS |FAIL |ℹ |✖ |.*error TS)/.test(x)).filter(x=>!x.startsWith('PASS ')).join('\n').slice(0,4200))
   if(r.status!==0)failed=true
   write(title+' exit '+r.status)
 }
 const rev=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'})
 write('Tracker local working tree • '+(rev.stdout||'unknown').trim()+' • Node '+process.version)
 const tests=['tests','src'].flatMap(dir=>fs.readdirSync(dir,{recursive:true}).filter(f=>/\.test\.ts$/.test(f)).map(f=>path.join(dir,f)))
 if(!tests.length)throw Error('No project tests found')
 check('Repository tests',['--test',...tests])
 check('SQLite and React regression checks',[__filename,'--regressions'])
 check('TypeScript',['node_modules/typescript/bin/tsc','--noEmit'])
 check('ESLint',['node_modules/eslint/bin/eslint.js','App.tsx','index.ts','src','tests'])
 write('Full results in '+log)
 process.exitCode=failed?1:0
}else{
const fs=require('fs'),ts=require('typescript'),M=require('module'),assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite')
const React=require('module').createRequire(require.resolve('react-test-renderer'))('react'),R=require('react-test-renderer')
global.IS_REACT_ACT_ENVIRONMENT=true
for(const ext of ['.ts','.tsx'])require.extensions[ext]=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,p)
let db
const bridge={execAsync:async q=>db.exec(q),runAsync:async(q,...a)=>{const r=db.prepare(q).run(...a.flat());return {...r,lastInsertRowId:r.lastInsertRowid}},getFirstAsync:async(q,...a)=>db.prepare(q).get(...a.flat())??null,getAllAsync:async(q,...a)=>db.prepare(q).all(...a.flat()),withTransactionAsync:async f=>{db.exec('BEGIN');try{await f();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}
const orig=M._load
M._load=function(n,...a){if(n==='react')return React;if(n==='expo-sqlite')return {openDatabaseAsync:async()=>bridge};if(n==='react-native')return {StyleSheet:{create:s=>s},View:'View',Pressable:'Pressable',TextInput:'TextInput',Text:'Text',ScrollView:'ScrollView',Modal:({visible,children})=>visible?children:null};if(n==='@expo/vector-icons')return {Ionicons:'Icon'};return orig.call(this,n,...a)}
const D=require('./src/db/database.ts'),{InvestmentsScreen}=require('./src/screens/InvestmentsScreen.tsx')
let pass=0,fail=0
async function run(name,f){db=new DatabaseSync(':memory:');await D.initDatabase();let acc=await D.getAccounts(1),bank=acc.find(a=>a.kind==='bank').id
let base={workspaceId:1,symbol:'A',broker:'Groww',accountId:bank},buy=x=>D.buyInvestmentLot({...base,units:2,totalCostRupees:100,fundingSource:'bank',...x}),sell=x=>D.sellInvestmentUnits({...base,unitsToSell:1,grossProceedsRupees:80,...x}),deposit=x=>D.transferBrokerCash({...base,direction:'deposit',amountRupees:200,...x}),block=x=>D.applyIpoMandate({...base,blockedRupees:100,...x}),allot=x=>D.updateIpoAllotment({mandateId:1,unitsAllotted:1,allottedRupees:100,...x}),one=q=>db.prepare(q).get()
try{await f({bank,acc,buy,sell,deposit,block,allot,one});console.log('PASS',name);pass++}catch(e){console.log('FAIL',name,e.message.slice(0,400));fail++}finally{db.close()}}
;(async()=>{
for(const [name,kind,x] of [
['Missing bank','buy',{accountId:null}],['Unknown bank','buy',{accountId:9999}],['Wrong workspace purchase','buy',{workspaceId:2}],['Wrong workspace IPO','block',{workspaceId:2}],['Wrong workspace deposit','deposit',{workspaceId:2}],['Missing IPO account','block',{accountId:null}],['Cash as bank','buy',{accountId:1}],['Fractional units','buy',{units:1.5}],['Negative fee','buy',{feesRupees:-10}],['Negative cost masked by fee','buy',{totalCostRupees:-1,feesRupees:20}],['Fractional paisa','deposit',{amountRupees:1.005}],['Invalid funding rail','buy',{fundingSource:'unknown'}]])await run(name,async h=>{if(name==='Fractional units'){await h.buy(x);assert.equal(h.one('select remaining_units x from investment_lots').x,1.5)}else await assert.rejects(h[kind](x))})
await run('Archived account',async h=>{await D.archiveAccount(h.bank);await assert.rejects(h.buy())})
for(const x of [{unitsAllotted:0},{allottedRupees:0},{unitsAllotted:1.5},{allottedRupees:-5},{allottedRupees:120}])await run('Allot '+JSON.stringify(x),async h=>{await h.block();await assert.rejects(h.allot(x));assert.equal(h.one('select status from investment_mandates').status,'blocked')})
await run('Release explicit zero',async h=>{await h.block();await h.allot({action:'no_allotment',allottedRupees:0,unitsAllotted:0});assert.equal(h.one('select status from investment_mandates').status,'released')})
await run('Double allotment',async h=>{await h.block();await h.allot();await assert.rejects(h.allot())})
for(const x of [{unitsToSell:1.5},{sellFeesRupees:-1},{sellFeesRupees:90},{unitsToSell:3}])await run('Sale '+JSON.stringify(x),async h=>{await h.buy();if(x.unitsToSell===1.5){await h.sell(x);assert.equal(h.one('select remaining_units x from investment_lots').x,0.5)}else await assert.rejects(h.sell(x))})
for(const op of ['withdraw','buy'])await run('Broker isolation '+op,async h=>{await h.deposit();await assert.rejects(op==='withdraw'?h.deposit({broker:'Zerodha',direction:'withdraw'}):h.buy({broker:'Zerodha',fundingSource:'broker_cash'}))})
await run('Select broker lot',async h=>{await h.buy();await h.buy({broker:'Zerodha',totalCostRupees:20});await h.sell({broker:'Zerodha'});assert.equal(h.one('select realised_gain_paise from investment_disposals').realised_gain_paise,7000)})
await run('FIFO by trade date',async h=>{await h.buy({tradeDate:'2025-05-02'});await h.buy({tradeDate:'2025-05-01',totalCostRupees:20});await h.sell();assert.equal(h.one('select realised_gain_paise from investment_disposals').realised_gain_paise,7000)})
await run('Sale before purchase',async h=>{await h.buy({tradeDate:'2025-05-02'});await assert.rejects(h.sell({tradeDate:'2025-05-01'}))})
await run('Full sale and withdrawal',async h=>{await h.buy();await h.sell({unitsToSell:2,grossProceedsRupees:120});await h.deposit({direction:'withdraw',amountRupees:120});assert.equal(h.one('select current_balance_paise b from accounts where id='+h.bank).b,2000)})
for(const name of ['Four places','Negative buy','Blank units','Decimal units','Buy broker field','Bank excludes cash','Two sell choices'])await run('UI '+name,async h=>{
let root,calls=0
await R.act(async()=>{root=R.create(React.createElement(InvestmentsScreen,{theme:{},accounts:h.acc,workspaceId:1,currency:'₹',brokerCashPaise:0,disposals:[],lots:['Groww','Zerodha'].map((broker,i)=>({id:i+1,symbol:'XYZ',broker,remainingUnits:2,remainingCostPaise:100,origin:'market'})),mandates:[{id:1,symbol:'A',blockedPaise:10000,status:'blocked'}],onUpdateAllotment:async x=>{await h.allot(x);calls++}}))})
const all=t=>root.root.findAllByType(t),tap=async text=>{let btn=all('Pressable').find(b=>b.findAllByType('Text').some(c=>c.children.join('').trim()===text));assert.ok(btn,text);await R.act(async()=>{await btn.props.onPress()})}
await tap(name==='Blank units'?'Allotment':name==='Two sell choices'?'Sell':'Buy')
let fields=all('TextInput')
if(name==='Blank units'){await h.block();await tap('Confirm');assert.equal(calls,0);assert.equal(h.one('select status s from investment_mandates').s,'blocked')}
if(name==='Buy broker field')assert.ok(all('Text').some(x=>x.children.join('').includes('Zerodha')))
if(name==='Bank excludes cash')assert.ok(all('Text').filter(x=>x.children.join('')==='Cash').length===1 && all('Text').some(x=>x.children.join('')==='Bank / UPI'))
if(name==='Two sell choices')assert.equal(all('Text').filter(x=>x.children.join('').includes('XYZ')&&x.children.join('').includes('•')).length,2)
if(name==='Four places'){let i=fields.find(v=>v.props.placeholder==='Units');await R.act(async()=>i.props.onChangeText('1.2345'));assert.equal(i.props.value,'1.2345')}
if(name==='Negative buy'){let i=fields.find(v=>v.props.placeholder?.startsWith('Total'));await R.act(async()=>i.props.onChangeText('-500'));assert.notEqual(i.props.value,'500')}
if(name==='Decimal units'){let input=fields.find(x=>x.props.placeholder==='Units');await R.act(async()=>input.props.onChangeText('1.5'));assert.notEqual(input.props.value,'15')}
await R.act(async()=>root.unmount())
})
for(const op of ['purchase','ipo','deposit','withdraw','restore'])await run('Persist '+op,async h=>{
let expected=-10000
if(op==='purchase'||op==='restore')await h.buy()
if(op==='ipo'){await h.block();await h.allot()}
if(op==='deposit'||op==='withdraw'){await h.deposit();expected=-20000;if(op==='withdraw'){await h.deposit({direction:'withdraw',amountRupees:50});expected+=5000}}
if(op==='restore')await D.restoreBackupSnapshot(await D.exportBackupSnapshot())
else{await D.addTransaction({amount:1,type:'expense',categoryId:1,paymentMode:'UPI',note:'tea',accountId:h.bank});expected-=100}
assert.equal(h.one('select current_balance_paise b from accounts where id='+h.bank).b,expected)
assert.equal(h.one('select count(*) n from (select entry_id from ledger_postings group by entry_id having sum(delta_paise)<>0)').n,0)
})
for(const link of ['https://tracker.app/u/%ZZ','https://example.org/u/@jay','https://tracker.app/u/@jay/extra','http://tracker.app/u/@jay'])await run('Invalid profile '+link,async()=>assert.equal(require('./src/domain/identity.ts').parseTrackerQrOrLink(link).kind,'invalid'))
for(const entryKind of ['loan_given','loan_repayment_received','self_transfer','credit_card_payment','wallet_topup'])await run('Summary '+entryKind,async()=>{const r=require('./src/domain/financialSummary.ts').computeFinancialSummary([{entryKind,type:entryKind.includes('received')?'income':'expense',amount:100}]);assert.equal(r.netExpense+r.income,0)})
for(const toAccountId of [null,9999,1])await run('Pending transfer destination '+toAccountId,async h=>{await D.addPendingTransaction({amount:20,paymentMode:'UPI',note:'test'});await assert.rejects(D.approvePendingTransaction(1,1,'',{workspaceId:1,accountId:1,toAccountId,entryKind:'self_transfer'}));assert.equal((await D.getPendingTransactions()).length,1)})
for(const mode of ['normal','restore','partial','overpay','wrong direction','delete repaid','duplicate','negative','bad group','unowned','fractional','bad method'])await run('Dinner '+mode,async h=>{
let folks=[]
for(const name of ['Rahul','Satik']){let p=await D.addKhataPerson({workspaceId:1,name});folks.push({personId:p.id,name})}
const split=x=>D.recordSplitExpense({workspaceId:1,title:'Dinner',totalRupees:1200,method:'equal',includeYou:true,participants:folks,paymentMode:'UPI',accountId:h.bank,categoryId:1,...x})
const bad={duplicate:{participants:[folks[0],folks[0]]},negative:{method:'exact',yourValue:120000,participants:[{...folks[0],value:-1}]},'bad group':{groupId:999},unowned:{participants:[{personId:999,name:'Someone'}]},fractional:{totalRupees:1.005},'bad method':{method:'unknown',yourValue:2}}
if(bad[mode]){await assert.rejects(split(bad[mode]));assert.equal(h.one('select count(*) n from split_expenses').n,0);return}
await split()
if(mode==='restore')await D.restoreBackupSnapshot(await D.exportBackupSnapshot())
const pay=(amountRupees,direction='you_received')=>D.addKhataEntry({workspaceId:1,personId:folks[0].personId,direction,amountRupees,accountId:h.bank})
if(mode==='overpay')return assert.rejects(pay(401))
if(mode==='wrong direction')return assert.rejects(pay(100,'you_repaid'))
if(mode==='delete repaid'){await pay(100);const tx=(await D.getTransactions(1))[0];try{await D.deleteTransaction(tx.id)}catch(e){assert.match(e.message,/repay|settle|reconcil|allocat|linked/i)}assert.equal(h.one('select net_balance_paise n from khata_people where id=1').n,30000)}
if(mode==='partial')await pay(100)
assert.equal(h.one('select current_balance_paise b from accounts where id='+h.bank).b,mode==='partial'?-110000:-120000)
assert.equal((await D.getTransactions(1))[0].amountPaise,40000)
assert.equal(h.one("select sum(net_balance_paise) b from khata_people").b,mode==='partial'?70000:80000)
})
await run('Refund without purchase',async h=>{await D.addPendingTransaction({amount:100,paymentMode:'UPI',note:'Refund'});await assert.rejects(D.approvePendingTransaction(1,1,'',{workspaceId:1,accountId:h.bank,entryKind:'refund'}))})
for(const mode of ['QR decode','No invented code'])await run(mode,async()=>{
const loader=M._load
M._load=function(n,...args){if(n==='react-native-svg')return {__esModule:true,default:'Svg',Path:'Path',Rect:'Rect'};return loader.call(this,n,...args)}
let app
try{
const {KhataScreen}=require('./src/screens/KhataScreen.tsx')
await R.act(async()=>{app=R.create(React.createElement(KhataScreen,{people:[],workspaceId:1,userName:'A',publicCode:mode==='QR decode'?'58261409':'',currency:'₹',theme:{}}))})
const all=t=>app.root.findAllByType(t)
await R.act(async()=>all('Pressable').find(b=>b.findAllByType('Text').some(t=>t.children.join('')==='My QR')).props.onPress())
if(mode==='No invented code'){assert.ok(!all('Text').some(t=>/ID [0-9]{4} [0-9]{4}/.test(t.children.join(''))));return}
const rects=all('Rect');assert.ok(rects.length>30,'No encoded QR modules')
function decode(matrix){const w=(matrix.length+8)*8,p=new Uint8ClampedArray(w*w*4).fill(255);matrix.forEach((r,y)=>r.forEach((v,x)=>{if(v)for(let i=0;i<8;i++)for(let j=0;j<8;j++){const k=4*(((y+4)*8+i)*w+(x+4)*8+j);p.fill(0,k,k+3)}}));return require('jsqr')(p,w,w)?.data}
const url='tracker://u/58261409',q=require('qrcode-generator')(0,'M');q.addData(url);q.make()
assert.equal(decode(Array.from({length:q.getModuleCount()},(_,y)=>Array.from({length:q.getModuleCount()},(_,x)=>q.isDark(y,x)))),url)
const grid=Array.from({length:21},()=>Array(21).fill(false))
for(const r of rects.slice(1)){let {x,y}=r.props;grid[Math.round(y*25/124)-2][Math.round(x*25/124)-2]=true}
assert.equal(decode(grid),url)
}finally{M._load=loader;if(app)await R.act(async()=>app.unmount())}
})
for(const mode of ['edit link','edit cap','delete refunded','refund cap','refund restore'])await run(mode,async h=>{
const data={amount:100,type:'expense',categoryId:1,paymentMode:'UPI',note:'food',accountId:h.bank}
await D.addTransaction(data)
async function refund(n){await D.addPendingTransaction({amount:n,paymentMode:'UPI',note:'refund'});let p=(await D.getPendingTransactions())[0];await D.approvePendingTransaction(p.id,1,'refund',{entryKind:'refund',accountId:h.bank,workspaceId:1,refundOfTransactionId:1})}
await refund(60)
if(mode==='delete refunded')return assert.rejects(D.deleteTransaction(1))
if(mode==='refund cap')return assert.rejects(refund(50))
if(mode==='refund restore')await D.restoreBackupSnapshot(await D.exportBackupSnapshot())
else await D.updateTransaction(1,{...data,note:'updated food'})
if(mode==='edit cap')return assert.rejects(refund(50))
assert.equal(h.one('select refund_of_transaction_id r from transactions where id=2').r,1)
})
await run('broker case totals',async h=>{await h.deposit();await h.deposit({broker:'groww',direction:'withdraw',amountRupees:50});let p=await D.getInvestmentPortfolio(1);assert.equal(Object.values(p.brokerCashByBroker).reduce((a,b)=>a+b,0),p.brokerCashPaise)})
await run('ambiguous broker',async h=>{await h.buy();await h.buy({broker:'Zerodha'});await assert.rejects(h.sell({broker:undefined,unitsToSell:3}))})
await run('fractional holdings display',async h=>{await h.buy({units:0.4});let p=await D.getInvestmentPortfolio(1);assert.equal(require('./src/domain/investments.ts').summarizePortfolio(p).activeUnits,0.4)})
await run('invalid transfer direction',async h=>assert.rejects(h.deposit({direction:'bad'})))
await run('bad date',async h=>assert.rejects(h.buy({tradeDate:'2025-02-30'})))
await run('IPO account closed',async h=>{await h.block();await D.archiveAccount(h.bank);await assert.rejects(h.allot())})
await run('empty cash fee',async h=>assert.rejects(h.buy({totalCostRupees:0,feesRupees:10})))
await run('case normalized sell',async h=>{await h.buy();await h.sell({broker:'groww'});assert.equal(h.one('select remaining_units x from investment_lots').x,1)})
await run('zero expense',async h=>assert.rejects(D.addTransaction({amount:0,type:'expense',categoryId:1,paymentMode:'UPI',note:'zero'})))
await run('negative expense',async h=>assert.rejects(D.addTransaction({amount:-100,type:'expense',categoryId:1,paymentMode:'UPI',note:'negative'})))
await run('pending duplicate replay',async h=>{let x={amount:50,paymentMode:'UPI',note:'X'};await D.addPendingTransaction(x);for(let i=0;i<2;i++)await D.approvePendingTransaction(1,1,'',{accountId:h.bank});assert.equal((await D.getTransactions(1)).length,1)})
await run('profile nested path',async()=>assert.equal(require('./src/domain/identity.ts').parseTrackerQrOrLink('https://tracker.app/other/u/@jay').kind,'invalid'))
await run('profile scheme extra path',async()=>assert.equal(require('./src/domain/identity.ts').parseTrackerQrOrLink('tracker://u/58261409/extra').kind,'invalid'))

for(const mode of ['Home hold','Home credit','Plan default','Plan safe','Plan overspent'])await run(mode,async()=>{
const loader=M._load
M._load=function(n,...a){if(n==='react-native')return {...loader.call(this,n,...a),Animated:{View:'AnimatedView',Value:class{},parallel:()=>({start(){}}),timing(){},spring(){}}}
if(n.endsWith('TrendBarChart'))return {TrendBarChart:'Trend'}
if(n.endsWith('HeroCircleBackdrop'))return {HeroCircleBackdrop:'Hero'}
return loader.call(this,n,...a)}
let app
try{
const Home=mode.startsWith('Home')
const C=Home?require('./src/screens/HomeScreen.tsx').HomeScreen:require('./src/screens/PlanScreen.tsx').PlanScreen
let props={theme:{},currency:'₹',workspaceId:1,userName:'Aryan',monthlyBudget:5000,categories:[],goals:[],bills:[],transactions:[],scrollY:{interpolate:()=>0},salaryPlan:mode==='Plan default'?null:{takeHomePaise:2000000,needsPct:50,wantsPct:30,savingsPct:20,paydayDay:1},accounts:[{kind:'bank',currentBalancePaise:2000000}],pendingCount:0}
if(mode==='Home hold')props.blockedMandatePaise=1000000
if(mode==='Home credit')props.accounts.push({kind:'credit_card',currentBalancePaise:-300000})
if(mode==='Plan overspent')props.bills=[{id:1,title:'Rent',dueDay:1,amountPaise:1800000}]
await R.act(async()=>app=R.create(React.createElement(C,props)))
const all=t=>app.root.findAllByType(t)
if(mode==='Plan default'){
let b=all('Pressable').find(x=>x.findAllByType('Text').some(t=>t.children.join('').includes('Set Up')));await R.act(async()=>b.props.onPress())
assert.notEqual(all('TextInput')[0].props.value,'50000');return}
let texts=all('Text').map(t=>t.children.join(''))
if(Home)assert.ok(texts.find(t=>t.includes('Available cash'))?.includes(mode==='Home hold'?'₹10,000':'₹20,000'),texts.find(t=>t.includes('Available cash')))
else assert.ok(texts.includes(mode==='Plan safe'?'₹5,000':'₹0'),texts.slice(0,8).join(' / '))
}finally{M._load=loader;if(app)await R.act(async()=>app.unmount())}
})
let queue=[],RootApp,scanFails=false
const prev=M._load
const listen={addEventListener:()=>({remove(){}}),addListener:()=>({remove(){}}),getInitialURL:async()=>null}
M._load=function(n,...args){
 if(n==='expo')return {registerRootComponent:C=>RootApp=C}
 if(n==='react-native')return {...prev.call(this,n,...args),ActivityIndicator:'Spinner',Platform:{OS:'android'},Animated:{ScrollView:'ScrollView',View:'View',event:()=>()=>{},Value:class{interpolate(){return 0}setValue(){}}},AppState:listen,Linking:listen,DeviceEventEmitter:listen}
 if(n==='react-native-safe-area-context')return {SafeAreaProvider:'Safe',useSafeAreaInsets:()=>({top:0,bottom:0})}
 if(n.startsWith('@expo-google-fonts'))return {useFonts:()=>[true]}
 if(n.startsWith('expo-')&&n!=='expo-sqlite')return {BlurView:'Blur',StatusBar:'Status'}
 if(n.includes('/native/tackerGesture'))return new Proxy({},{get:(_,k)=>k==='consumePendingQuickTransactions'?async()=>queue.splice(0):k==='scanRecentPaymentSms'?async()=>{if(scanFails)throw Error('offline')}:async()=>false})
 if(n.includes('/hooks/useDoubleShake'))return {useDoubleShake:()=>{}}
 if(n.includes('/googleDriveBackup'))return {}
 if(n.startsWith('./src/components/')||n.startsWith('./src/screens/'))return new Proxy({},{get:(_,k)=>k})
 return prev.call(this,n,...args)
}
require('./index.ts')
for(const mode of ['credit','fresh','returning','pin before setup','scanner unavailable','missing identity'])await run('Launch '+mode,async()=>{
if(mode==='credit')queue.push({amount:125,type:'income',paymentMode:'UPI',note:'Swiggy',merchantHint:'swiggy'})
scanFails=mode==='scanner unavailable'
if(mode!=='fresh')await D.updateSettings({profileDone:true,userName:'Aryan',userHandle:(mode==='returning'||scanFails)?'aryan':'',publicCode:'58261409',appPinHash:mode==='pin before setup'?'saved':''})
let app
await R.act(async()=>{app=R.create(React.createElement(RootApp))})
try{
const has=t=>app.root.findAllByType(t).length>0
if(mode==='credit'){console.log('credit result',haskind());function haskind(){return db.prepare('select type,entry_kind,amount from transactions').all()};assert.equal(haskind().length,0);assert.equal((await D.getPendingTransactions()).length,1)}else if(mode==='fresh')assert.ok(has('GestureGateScreen'))
else if(mode==='pin before setup')assert.ok(has('PinLockModal')&&!has('GestureGateScreen'))
else if(scanFails)assert.ok(!has('GestureGateScreen')&&(has('HomeScreen')||app.root.findAllByType('Text').some(t=>t.children.join('').includes('Retry'))))
else assert.ok(has('HomeScreen'))
}finally{await R.act(async()=>app.unmount())}
})
console.log({pass,fail});process.exitCode=fail?1:0
})()

}
