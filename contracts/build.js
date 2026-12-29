const solc=require("solc"),fs=require("fs");const src={};for(const f of["NumnEscrow.sol","Bad.sol"])src[f]={content:fs.readFileSync(f==="Bad.sol"?"test/Bad.sol":f,"utf8")};
const o=JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:src,settings:{optimizer:{enabled:true,runs:200},evmVersion:"paris",outputSelection:{"*":{"*":["abi","evm.bytecode.object","evm.deployedBytecode.object"]}}}})));
for(const e of o.errors||[])console.log(e.formattedMessage);const out={};for(const f in o.contracts)for(const c in o.contracts[f]){const x=o.contracts[f][c];out[c]={abi:x.abi,bytecode:"0x"+x.evm.bytecode.object,runtime:"0x"+x.evm.deployedBytecode.object}}
fs.writeFileSync("build.json",JSON.stringify(out));for(const c in out)console.log(c,(out[c].runtime.length-2)/2,"bytes");
