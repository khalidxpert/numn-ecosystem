const g=require("ganache"),{ethers}=require("ethers"),B=require("./build.json"),assert=require("assert");let n=0;
(async()=>{
 const p=g.provider({logging:{quiet:true},wallet:{totalAccounts:8,defaultBalance:1e6},chain:{hardfork:"merge"}}),P=new ethers.BrowserProvider(p,undefined,{cacheTimeout:-1,polling:true,pollingInterval:20}),S=await Promise.all([0,1,2,3,4,5].map(i=>P.getSigner(i)));
 const [arb,fee,buyer,seller,other,arb2]=S,E=ethers.parseEther;
 const c=await new ethers.ContractFactory(B.NumnEscrow.abi,B.NumnEscrow.bytecode,arb).deploy(arb.address,fee.address);await c.waitForDeployment();const C=await c.getAddress();
 const G={},bal=a=>P.send("eth_getBalance",[a,"latest"]).then(BigInt),jump=async d=>{await p.request({method:"evm_increaseTime",params:[d*86400]});await p.request({method:"evm_mine",params:[]})};
 const ok=(t,x)=>{assert(x,t);n++;console.log("ok  ",t)};
 const no=async(t,f,name)=>{let e=null;try{const r=await f();await r.wait()}catch(x){e=x}assert(e,"should fail: "+t);if(name){const h=e.data&&typeof e.data==="string"?e.data:JSON.stringify(e.info||e.message||"");assert(h.includes(c.interface.getError(name).selector.slice(2)),t+" wrong reason "+h.slice(0,300)+e.message.slice(0,200))}n++;console.log("ok   refused:",t)};
 const T=async x=>(await (await x).wait());
 const open=async(v=E("100"),days=4,rev=1,s=seller)=>{await T(c.connect(buyer).open(ethers.encodeBytes32String("F1"),s.address||s,days,rev,{value:v,...G}));return await c.count()};
 const diff=async(as,f)=>{const a=await Promise.all(as.map(x=>bal(x.address)));await f();const b=await Promise.all(as.map(x=>bal(x.address)));return b.map((x,i)=>x-a[i])};
 await p.request({method:"miner_setGasPrice",params:["0x0"]}).catch(()=>{});

 // gas is paid by callers, so callers' own change is compared with a small allowance
 const near=(x,y)=>(x>y?x-y:y-x)<E("0.05");
 let id=await open();ok("contract holds the coins",await bal(C)===E("100")&&await c.held()===E("100"));
 await no("seller can't accept for the buyer",()=>c.connect(seller).accept(id,G),"NotAllowed");await no("stranger can't accept",()=>c.connect(other).accept(id,G),"NotAllowed");
 await no("arbiter can't touch an order without a dispute",()=>c.connect(arb).resolve(id,0,G),"WrongState");await no("buyer can't pretend delivery",()=>c.connect(buyer).deliver(id,G),"NotAllowed");
 await no("seller can't claim before delivery",()=>c.connect(seller).claim(id,G),"WrongState");await no("buyer can't cancel early",()=>c.connect(buyer).cancelLate(id,G),"TooEarly");
 await T(c.connect(seller).deliver(id,G));await no("seller can't claim at once",()=>c.connect(seller).claim(id,G),"TooEarly");await no("buyer can't cancel after delivery",()=>c.connect(buyer).cancelLate(id,G),"WrongState");
 let d=await diff([seller,fee],()=>T(c.connect(buyer).accept(id,G)));ok("90 to seller, 10 fee",d[0]===E("90")&&d[1]===E("10")&&await bal(C)===0n&&await c.held()===0n);
 for(const [t,f] of [["accept",()=>c.connect(buyer).accept(id,G)],["refund",()=>c.connect(seller).refund(id,G)],["dispute",()=>c.connect(buyer).dispute(id,G)]])await no("closed order: "+t,f,"WrongState");
 id=await open();d=await diff([buyer,fee],()=>T(c.connect(seller).refund(id,G)));ok("refund is full, no fee",d[0]===E("100")&&d[1]===0n);
 id=await open();await T(c.connect(seller).deliver(id,G));await T(c.connect(buyer).sendBack(id,G));ok("sent back: active again",(await c.orders(id)).state===1n);await T(c.connect(seller).deliver(id,G));await no("no revisions left",()=>c.connect(buyer).sendBack(id,G),"WrongState");
 await jump(6.9);await no("6.9 days: not yet",()=>c.connect(seller).claim(id,G),"TooEarly");await jump(0.2);d=await diff([seller,fee],()=>T(c.connect(seller).claim(id,G)));ok("7 days without an answer: seller collects",near(d[0],E("90"))&&d[1]===E("10"));
 id=await open(E("50"),2);await jump(3.9);await no("less than 2 days late",()=>c.connect(buyer).cancelLate(id,G),"TooEarly");await jump(0.2);d=await diff([buyer,fee],()=>T(c.connect(buyer).cancelLate(id,G)));ok("late: buyer takes everything back",near(d[0],E("50"))&&d[1]===0n);
 id=await open();await no("stranger can't dispute",()=>c.connect(other).dispute(id,G),"NotAllowed");await T(c.connect(seller).deliver(id,G));await T(c.connect(buyer).dispute(id,G));await jump(10);await no("no claim during a dispute",()=>c.connect(seller).claim(id,G),"WrongState");
 await no("only the arbiter decides",()=>c.connect(seller).resolve(id,10000,G),"NotAllowed");await no("share over 100%",()=>c.connect(arb).resolve(id,10001,G),"BadInput");
 d=await diff([seller,buyer,fee],()=>T(c.connect(arb).resolve(id,3000,G)));ok("30/70 decision",d[0]===E("27")&&d[1]===E("70")&&d[2]===E("3"));
 id=await open();await T(c.connect(seller).dispute(id,G));await jump(59);await no("59 days: not yet",()=>c.connect(buyer).splitStale(id,G),"TooEarly");await jump(2);d=await diff([seller,fee],()=>T(c.connect(buyer).splitStale(id,G)));ok("arbiter silent 60 days: half each",d[0]===E("45")&&d[1]===E("5"));
 await no("zero coins",()=>open(0n),"BadInput");await no("order to yourself",()=>c.connect(buyer).open(ethers.ZeroHash,buyer.address,1,1,{value:E("1"),...G}),"BadInput");await no("0 days",()=>open(E("1"),0),"BadInput");await no("order 999 does not exist",()=>c.connect(buyer).accept(999,G),"NotAllowed");
 await no("plain transfer to the contract is refused",()=>buyer.sendTransaction({to:C,value:1n,...G}));
 // hostile seller
 const bad=await new ethers.ContractFactory(B.Bad.abi,B.Bad.bytecode,other).deploy(C);await bad.waitForDeployment();const A=await bad.getAddress();
 for(const m of[1,3]){await T(bad.setMode(m,G));id=await open(E("10"),2,0,A);d=await diff([fee],()=>T(c.connect(buyer).accept(id,G)));ok("hostile seller (mode "+m+") can't block the close",d[0]===E("1")&&(await c.orders(id)).state===4n)}
 ok("refused coins are kept for them",await c.balances(A)===E("18")&&await c.held()===E("18")&&await bal(C)===E("18"));await T(bad.setMode(0,G));await T(bad.withdraw(G));ok("they can collect later",await bal(A)===E("18")&&await c.held()===0n);await no("not twice",()=>bad.withdraw(G));
 // re-entrancy
 const keep=await open(E("500"));await T(bad.setMode(2,G));id=await open(E("10"),2,0,A);await T(c.connect(buyer).accept(id,G));ok("re-entrancy gains nothing",(await bad.again())===false&&await bal(C)===E("500")&&await c.held()===E("500"));
 await T(c.connect(buyer).accept(keep,G));
 // roles
 await no("stranger can't change the fee wallet",()=>c.connect(other).setFeeReceiver(other.address,G),"NotAllowed");await T(c.offerArbiter(arb2.address,G));await no("wrong person can't take the role",()=>c.connect(other).takeArbiter(G),"NotAllowed");await T(c.connect(arb2).takeArbiter(G));ok("arbiter handed over",await c.arbiter()===arb2.address);await no("old arbiter is out",()=>c.connect(arb).setFeeReceiver(arb.address,G),"NotAllowed");
 // random play: coins in the contract always equal what is owed
 let seed=7;const r=k=>(seed=(seed*1103515245+12345)%2147483648)%k;const acts=0;let done=0;
 for(let i=0;i<260;i++){const cnt=Number(await c.count());const x=BigInt(cnt-r(8));const who=[buyer,seller,arb2][r(3)];const f=[()=>open(BigInt(10000+r(1e9))),()=>c.connect(who).deliver(x,G),()=>c.connect(who).sendBack(x,G),()=>c.connect(who).accept(x,G),()=>c.connect(who).refund(x,G),()=>c.connect(who).claim(x,G),()=>c.connect(who).cancelLate(x,G),()=>c.connect(who).dispute(x,G),()=>c.connect(who).resolve(x,r(10001),G),()=>c.connect(who).splitStale(x,G)][r(10)];try{const t=await f();if(t.wait)await t.wait();done++}catch(e){}if(r(6)===0)await jump(r(9));assert.equal(await bal(C),await c.held(),"step "+i)}
 let owed=0n;for(let i=1n;i<=await c.count();i++){const o=await c.orders(i);if(o.state!==4n)owed+=o.amount}ok("260 random steps ("+done+" went through): balance = held = open orders",owed===await c.held()&&owed===await bal(C));
 const gas=await c.connect(buyer).open.estimateGas(ethers.ZeroHash,seller.address,3,1,{value:E("1")});console.log("gas open",gas.toString(),"| checks",n);process.exit(0)})().catch(e=>{console.error("FAIL",e.message.slice(0,600));process.exit(1)});
