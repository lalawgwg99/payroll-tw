// 薪算通引擎法規驗算（node tests/engine.test.js）
// 從 index.html 抽出計算引擎段落執行，不需瀏覽器。
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const code = html.slice(html.indexOf("const HI_LEVELS_115"), html.indexOf("/* ===== UI"));
global.localStorage = { _: {}, getItem(k){ return this._[k] || null; },
  setItem(k,v){ this._[k] = v; }, removeItem(k){ delete this._[k]; } };

let pass = 0, fail = 0;
function eq(name, got, want){
  if (got === want) { pass++; }
  else { fail++; console.log("FAIL", name, "got", got, "want", want); }
}
function ok(name, cond){ eq(name, !!cond, true); }

const tests = `
function emp(o){ return sanitizeEmp(Object.assign(
  {id:"e1",name:"測試",hire:"2020-01-01",base:36000,allow:0,fullBonus:0,active:true}, o||{})); }
function setup(e, att, settings){
  DB = { employees:[e], att:att||{}, settings:settings||null, plan:null, seq:9,
         firstUse:Date.now(), company:{lateMode:"record",personalFullDeduct:"proportional"} };
  DB_VER++;
}
const M = "2026-12";
// 加班逐筆（時薪基準 150）
let e = emp();
setup(e, {[M+"|e1"]: sanitizeAtt({otEntries:
  [...Array(10)].map(()=>({type:"weekday",hours:1}))
    .concat([{type:"restday",hours:6},{type:"restday",hours:6}])})});
eq("平日10天各1h+休息日2天各6h=4800", calcOne(e,M).otPay, 4800);
setup(e, {[M+"|e1"]: sanitizeAtt({otEntries:[{type:"national",hours:2},{type:"national",hours:18}]})});
eq("國定2h+18h逐日=4800", calcOne(e,M).otPay, 4800);
setup(e, {[M+"|e1"]: sanitizeAtt({otEntries:[{type:"weekday",hours:2,comp:true}]})});
let r = calcOne(e,M);
eq("換補休不給加班費", r.otPay, 0); eq("補休時數2", r.compHours, 2);
// 病假給薪比例
setup(e, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8}]})}, {sickPayRatio:1});
eq("病假100%給薪不扣", calcOne(e,M).deduct, 0);
setup(e, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8}]})}, {sickPayRatio:0});
eq("病假0%給薪扣1200", calcOne(e,M).deduct, 1200);
setup(e, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8}]})});
eq("病假半薪扣600", calcOne(e,M).deduct, 600);
// 全勤：病假1天扣1/30、超過10天扣全部、生理假不扣、事假比例
let eFull = emp({fullBonus:3000});
setup(eFull, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8}]})});
eq("全勤病假1天扣100", calcOne(eFull,M).fullDeduct, 100);
setup(eFull, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:88}]})});
eq("全勤病假11天按比例扣1100", calcOne(eFull,M).fullDeduct, 1100);
setup(eFull, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"menstrual",hours:8}]})});
eq("生理假不扣全勤", calcOne(eFull,M).fullDeduct, 0);
setup(eFull, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"personal",hours:8}]})});
eq("事假全勤比例扣100", calcOne(eFull,M).fullDeduct, 100);
// 職災上限 72,800
let eHigh = emp({base:100000}); setup(eHigh, {});
r = calcOne(eHigh,M);
eq("勞保上限45800", r.laborWage, 45800);
eq("災保級距72800", r.injuryWage, 72800);
eq("職災費153", r.inj, 153);
// 雇主補充保費：勞報不計
let eLabor = emp({incomeType:"labor",base:100000}); setup(eLabor, {});
r = calcOne(eLabor,M);
eq("勞報10萬雇主補充保費0", employerSuppPremium(S(M),[r]), 0);
eq("勞報補充保費2110", r.suppEmp, 2110);
eq("勞報扣繳10%", r.tax, 10000);
// 時薪制請假不倒扣
let eHour = emp({payType:"hourly",hourlyWage:200,base:0});
setup(eHour, {[M+"|e1"]: sanitizeAtt({workHours:0,leaves:[{type:"sick",hours:8}]})});
r = calcOne(eHour,M);
eq("時薪0工時病假不扣薪", r.deduct, 0);
ok("時薪病假半薪給付實發不負", r.net >= 0);
// 代扣稅查表法
eq("查表42000扶養0扣0", withholdingTableTax(42000,0), 0);
eq("查表40020扶養0扣0", withholdingTableTax(40020,0), 0);
eq("查表90501扶養0扣2020", withholdingTableTax(90501,0), 2020);
eq("查表100000扶養1扣2050", withholdingTableTax(100000,1), 2050);
eq("查表150000扶養2扣6360", withholdingTableTax(150000,2), 6360);
eq("查表190501扶養0扣15340", withholdingTableTax(190501,0), 15340);
let eTax = emp({base:42000}); setup(eTax, {});
eq("預設查表月薪42000扣0", calcOne(eTax,M).tax, 0);
let eTax5 = emp({base:42000,taxMode:"5pct"}); setup(eTax5, {});
eq("5%方式42000扣2100", calcOne(eTax5,M).tax, 2100);
// 補充保費上限與4倍
eq("獎金費基上限1000萬", suppPremiumEmp(S(M),45800,20000000,20000000), 211000);
eq("獎金30萬投保45800扣2464", suppPremiumEmp(S(M),45800,300000,300000), 2464);
eq("獎金未逾4倍不扣", suppPremiumEmp(S(M),45800,100000,100000), 0);
// 免稅伙食 3,000
let eMeal = emp({base:40000,mealAllowance:5000}); setup(eMeal, {});
r = calcOne(eMeal,M);
eq("伙食免稅上限3000", r.mealExempt, 3000);
eq("伙食計入應發", r.gross, 45000);
// 46小時免稅加班排除應稅
setup(e, {[M+"|e1"]: sanitizeAtt({otEntries:[...Array(10)].map(()=>({type:"weekday",hours:2}))})});
r = calcOne(e,M);
ok("46h內加班全免稅", r.otExempt === r.otPay && r.otPay > 0);
// 破月計薪：12/16到職，月薪30000，在職16天
let eMid = emp({base:30000,hire:"2026-12-16"}); setup(eMid, {});
r = calcOne(eMid,M);
eq("破月在職16天", r.employedDays, 16);
eq("破月本薪16000", r.basePay, 16000);
ok("破月勞保按日小於整月", r.laborEmp < calcOne(emp({base:30000}),M).laborEmp);
// 月中離職健保月底不在保不收
let eLeave = emp({base:30000,leaveDate:"2026-12-15",active:false}); setup(eLeave, {});
r = calcOne(eLeave,M);
eq("月中離職健保個人0", r.hiEmp, 0);
eq("離職破月本薪15000", r.basePay, 15000);
// 年度彙總月份依到離職
eq("2026年中到職月份數", employedMonthsInYear(emp({hire:"2026-07-01"}),"2026").length, 6);
eq("全年在職12個月", employedMonthsInYear(emp({hire:"2020-01-01"}),"2026").length, 12);
// 參數浮點容差
ok("approxEq otWeekday 1.3333視同4/3", approxEq([1.3333,1.6667],[4/3,5/3],"otWeekday"));
ok("approxEq otRestday 2.6667視同8/3", approxEq([1.3333,1.6667,2.6667],[4/3,5/3,8/3],"otRestday"));
ok("approxEq 一般數字墊償0.025%≠0.030%可存", !approxEq(0.00030, 0.00025, "padFundRate"));
ok("approxEq 一般數字浮點誤差視同", approxEq(5.17/100, 0.0517, "hiRate"));
eq("116覆寫不被migrate刪", (migrateSettings({minWage:29500})||{}).minWage, 29500);
eq("hourlyDivisor0剔除", sanitizeSettings({hourlyDivisor:0}), null);
ok("真自訂保留", !!(migrateSettings({minWage:31000})||{}).minWage);
eq("壞設定費率>100%剔除", sanitizeSettings({hiRate:5.17}), null);
// XSS id 清洗
let ex = sanitizeEmp({id:"x');alert(1);//",name:"惡意",hire:"2020-01-01",base:30000});
ok("惡意id被換掉", /^[A-Za-z0-9_-]{1,64}$/.test(ex.id));
// 資遣年資含頭尾
eq("資遣年資滿4年基數2", severanceCalc(emp({hire:"2023-01-01"}),"2026-12-31",30000,0,true).base, 2);
eq("資遣費60000", severanceCalc(emp({hire:"2023-01-01"}),"2026-12-31",30000,0,true).severance, 60000);
// 特休
eq("年資6年11月特休15天", annualLeaveDays("2020-01-01","2026-12-28",S(M)), 15);
eq("年資6個月特休3天", annualLeaveDays("2026-06-01","2026-12-01",S(M)), 3);
// 116 參數切換
eq("116最低工資30900", S("2027-01").minWage, 30900);
eq("115最低工資29500", S("2026-12").minWage, 29500);
eq("116勞保費率12%", S("2027-01").laborOrdinaryRate, 0.12);
// 借款扣回與餘額
let eLoan = emp({loanTotal:10000,loanMonthly:3000,loanStartMonth:"2026-10"});
setup(eLoan, {}); r = calcOne(eLoan,M);
eq("借款第3期扣3000", r.loanDeduct, 3000);
eq("借款餘額1000", r.loanBalance, 1000);
// 遲到扣薪設定
setup(e, {[M+"|e1"]: sanitizeAtt({lateMin:60})});
eq("遲到預設不扣", calcOne(e,M).lateDeduct, 0);
DB.company.lateMode = "deduct";
eq("遲到扣薪60分扣150", calcOne(e,M).lateDeduct, 150);
// 眷屬上限3口
let eDep = emp({base:36000,hiDep:3}); setup(eDep, {});
r = calcOne(eDep,M);
eq("健保眷屬3口=本人x4", r.hiEmp, r.hiOne*4);
// 固定迴歸範例（本薪35000+津貼2000+全勤2000、眷屬1、自提6%）
let eFix = emp({base:35000,allow:2000,fullBonus:2000,hiDep:1,penSelf:6});
setup(eFix, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8},{type:"personal",hours:4}],
  otEntries:[{type:"weekday",hours:2},{type:"weekday",hours:2},{type:"restday",hours:4}]})});
r = calcOne(eFix,M);
console.log("固定範例 net", r.net, "comTotal", r.comTotal, "otPay", r.otPay, "deduct", r.deduct);
ok("固定範例實發合理區間", r.net > 30000 && r.net < 42000);
// 身分切換
let eOwner = emp({identity:"owner"}); setup(eOwner, {});
r = calcOne(eOwner,M);
eq("負責人不參加就保", r.empEmp, 0);
eq("負責人勞退雇主不強制", r.penCom, 0);
let e65 = emp({identity:"over65"}); setup(e65, {});
eq("65歲不參加就保", calcOne(e65,M).empEmp, 0);

// 勞基法研究全文對照修正
let eFam = emp({fullBonus:3000});
setup(eFam, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"family",hours:8}]})});
eq("家庭照顧假不扣全勤", calcOne(eFam,M).fullDeduct, 0);
let eSickOrd = emp({base:30000,fullBonus:3000});
setup(eSickOrd, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8}]})});
r = calcOne(eSickOrd,M);
eq("病假扣薪順序官方範例扣548", r.deduct, 548);
eq("病假全勤扣100", r.fullDeduct, 100);
let eOwn2 = emp({identity:"owner",base:30000}); setup(eOwn2, {});
r = calcOne(eOwn2,M);
eq("負責人勞保最高級45800", r.laborWage, 45800);
eq("負責人災保最高級72800", r.injuryWage, 72800);
ok("負責人健保自付100%大於一般", r.hiEmp > 1500 && r.hiCom === 0);
let eDis = emp({identity:"disabled",disabilityLevel:"severe"}); setup(eDis, {});
r = calcOne(eDis,M);
eq("身障重度自付全額補助勞保0", r.laborEmp, 0);
eq("身障重度健保自付0", r.hiEmp, 0);
ok("身障雇主負擔不變", r.comTotal > 0);
let eRet = emp({identity:"retired65"}); setup(eRet, {});
r = calcOne(eRet,M);
eq("已領老年給付不保勞保", r.laborEmp, 0);
ok("已領老年給付仍保災保", r.inj > 0);
ok("已領老年給付勞退照提", r.penCom > 0);
eq("2/28到職破月3天", employedInMonth(emp({hire:"2026-02-28"}),"2026-02").insDays, 3);
eq("1/31到職破月1天", employedInMonth(emp({hire:"2026-01-31"}),"2026-01").insDays, 1);
eq("1/31離職破月30天", employedInMonth(emp({hire:"2020-01-01",leaveDate:"2026-01-31"}),"2026-01").insDays, 30);

// ===== AGT 複檢 8 項門檻 =====
// 身障補助同步折減，薪資條加減平
let eDis2 = emp({identity:"disabled",disabilityLevel:"moderate",hiDep:1}); setup(eDis2, {});
r = calcOne(eDis2,M);
eq("身障中度 laborEmp=ord+emp", r.laborEmp, r.ordEmp + r.empEmp);
ok("身障中度 hiEmp=補助後本人+眷屬原保費", r.hiEmp > r.hiOne*2); // 眷屬不補助
ok("身障中度自付減半", r.ordEmp > 0 && r.ordEmp < 600);
// 部分工時災保下限最低工資
eq("災保下限29500", injuryLevelFor(10000, S(M)), 29500);
let ePart = emp({payType:"hourly",hourlyWage:196,base:0});
setup(ePart, {[M+"|e1"]: sanitizeAtt({workHours:40})});
eq("部分工時災保級距29500", calcOne(ePart,M).injuryWage, 29500);
// 負責人健保下限
let eOwn3 = emp({identity:"owner",base:30000}); setup(eOwn3, {});
r = calcOne(eOwn3,M);
eq("負責人未滿5人健保下限42000", r.hiWage, 42000);
eq("負責人墊償0", r.pad, 0);
eq("負責人不計雇主補充保費受僱總額", employerSuppPremium(S(M),[r]), 0);
let eOwn4 = emp({id:"own",identity:"owner",base:30000});
let staff5 = [1,2,3,4,5].map(i=>emp({id:"s"+i,name:"員"+i,base:60000}));
DB = { employees:[eOwn4,...staff5], att:{}, settings:null, plan:null, seq:9, firstUse:Date.now(), company:{} }; DB_VER++;
r = calcOne(eOwn4,M);
ok("負責人5人以上健保不低於員工最高級", r.hiWage >= 60800);
// 國定8h+平日46h全額免稅
setup(e, {[M+"|e1"]: sanitizeAtt({otEntries:[{type:"national",hours:8}]
  .concat([...Array(23)].map(()=>({type:"weekday",hours:2})))})});
r = calcOne(e,M);
eq("國定8+平日46加班全額免稅", r.otExempt, r.otPay);
// 病假最低工資底線 26500+3000
let eFloor = emp({base:26500,fullBonus:3000});
setup(eFloor, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8}]})});
r = calcOne(eFloor,M);
ok("病假底線工資不低於29009", 29500 - r.fullDeduct - r.deduct >= 29009);
eq("病假底線實扣合計491", r.fullDeduct + r.deduct, 491);
// 病假+事假全勤累加
setup(eFull, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8},{type:"personal",hours:8}]})});
eq("病假+事假全勤累加扣200", calcOne(eFull,M).fullDeduct, 200);
setup(eFull, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:240},{type:"personal",hours:240}]})});
eq("全勤扣款上限原額3000", calcOne(eFull,M).fullDeduct, 3000);
// 全年病假逾30日扣全薪（前11個月已請30日，本月再請1日）
let attYear = {};
for(let i=1;i<=10;i++) attYear["2026-"+String(i).padStart(2,"0")+"|e1"] = sanitizeAtt({leaves:[{type:"sick",hours:24}]});
attYear[M+"|e1"] = sanitizeAtt({leaves:[{type:"sick",hours:8}]});
setup(e, attYear);
eq("病假逾30日扣全薪1200", calcOne(e,M).deduct, 1200);
// 生理假併病假：前月生理假4日，本月病假29日+生理1日，超出部分全扣
let attMen = {"2026-11|e1": sanitizeAtt({leaves:[{type:"menstrual",hours:32}]})};
attMen[M+"|e1"] = sanitizeAtt({leaves:[{type:"sick",hours:232},{type:"menstrual",hours:8}]});
setup(e, attMen);
// 已併入病假1日(8h)，本月半薪額度240-8=232h，病假232h全半薪，生理8h逾額全扣
eq("生理併病假逾額全扣", calcOne(e,M).deduct, Math.round(232*150*0.5)+1200);
// 特休週年後半月請假計入
let eAnn = emp({hire:"2020-03-16"});
DB = { employees:[eAnn], att:{"2026-03|e1":sanitizeAtt({leaves:[{type:"annual",hours:8,date:"2026-03-20"}]})},
       settings:null, plan:null, seq:9, firstUse:Date.now(), company:{} }; DB_VER++;
eq("特休週年後半月請假計入已休1天", annualBalance(eAnn,"2026-03").used, 1);
// 破月自訂固定加項 prorate
let eCus = emp({base:30000,hire:"2026-12-16",customItems:[{name:"職務加給",amount:6000,kind:"add",insured:false,taxable:true},{name:"宿舍",amount:3000,kind:"deduct",insured:false,taxable:false}]});
setup(eCus, {}); r = calcOne(eCus,M);
eq("破月自訂加項折算3200", r.customAdd, 3200);
eq("破月自訂扣項折算1600", r.customDeductItems, 1600);
// insureDate 採用
let eIns = emp({base:30000,hire:"2026-12-01",insureDate:"2026-12-16"});
eq("加保日保險天數15", employedInMonth(eIns,M).insDays, 15);
eq("加保日工資天數31", employedInMonth(eIns,M).days, 31);
// employerSupp 只扣應稅扣項：非應稅宿舍扣項不減 payIncome
let eSup = emp({base:60000,customItems:[{name:"宿舍",amount:10000,kind:"deduct",insured:false,taxable:false}]});
setup(eSup, {}); r = calcOne(eSup,M);
ok("payIncome不扣非應稅扣項", r.payIncome >= 60000);
// parttime/labor taxMode none
let eLabNone = emp({incomeType:"labor",base:100000,taxMode:"none"}); setup(eLabNone, {});
eq("勞報不代扣", calcOne(eLabNone,M).tax, 0);
let ePtNone = emp({incomeType:"parttime",base:100000,taxMode:"none"}); setup(ePtNone, {});
eq("兼職不代扣", calcOne(ePtNone,M).tax, 0);
// 時薪 wageBase 含伙食
let eHw = emp({payType:"hourly",hourlyWage:200,base:0,mealAllowance:3000});
setup(eHw, {[M+"|e1"]: sanitizeAtt({workHours:100})});
eq("時薪投保基數含伙食23000", wageBaseOf(eHw,M), 23000);
// XSS 日期清洗
let eHist = sanitizeEmp({name:"x",hire:"2020-01-01",base:30000,
  changeHistory:[{date:'2026-01-01"><svg onload=alert(1)>',text:"t"}],
  salaryHistory:[{date:"bad",base:1}]});
eq("異動日期注入被清", eHist.changeHistory[0].date, "");
eq("調薪日期注入被清", eHist.salaryHistory[0].date, "");
// ===== AGT 第三輪 P1/P2 =====
// P1-1 身障眷屬健保補助只補助本人：重度+2眷屬收眷屬部分
let eDis3 = emp({identity:"disabled",disabilityLevel:"severe",hiDep:2}); setup(eDis3, {});
r = calcOne(eDis3,M);
eq("身障重度本人健保0", r.hiOne, 0);
ok("身障重度+2眷屬健保收眷屬部分", r.hiEmp > 0);
// 對照同薪資一般員工眷屬保費：hiEmp 應等於一般員工 hiOne*2
let eNorm = emp({hiDep:2}); setup(eNorm, {});
let rNorm = calcOne(eNorm,M);
eq("身障重度+2眷屬=一般hiOnex2", r.hiEmp, rNorm.hiOne*2);
// P1-2 病假底線邊界：逾30日無薪全扣不退回（29500第31-35天扣4917）
let eMin = emp({base:29500});
let att31 = {};
for(let i=1;i<=10;i++) att31["2026-"+String(i).padStart(2,"0")+"|e1"] = sanitizeAtt({leaves:[{type:"sick",hours:24}]});
att31[M+"|e1"] = sanitizeAtt({leaves:[{type:"sick",hours:40}]});
setup(eMin, att31);
eq("最低工資病假第31-35天全扣4917", calcOne(eMin,M).deduct, 4917);
// 勞動部範例一 14500+15000請1日病假剩29009
let eEx1 = emp({base:14500,fullBonus:15000});
setup(eEx1, {[M+"|e1"]: sanitizeAtt({leaves:[{type:"sick",hours:8}]})});
r = calcOne(eEx1,M);
eq("勞動部範例一病假後工資29009", 29500 - r.fullDeduct - r.deduct, 29009);
// P1-3 CSV 千分位
eq("csvNum 35,000", csvNum("35,000"), 35000);
eq("csvNum NT$42,500", csvNum("NT$42,500"), 42500);
eq("csvNum 空白0", csvNum(""), 0);
eq("csvNum 1,234.5", csvNum("1,234.5"), 1234.5);
// P2-2 負責人歷史月份人數依該月在職：5名員工2026-06才到職，2026-05負責人下限42000
let eOwn5 = emp({id:"own",identity:"owner",base:30000});
let staffLater = [1,2,3,4,5].map(i=>emp({id:"t"+i,name:"員"+i,base:30000,hire:"2026-06-01"}));
DB = { employees:[eOwn5,...staffLater], att:{}, settings:null, plan:null, seq:9, firstUse:Date.now(), company:{} }; DB_VER++;
eq("負責人歷史月份未滿5人下限42000", calcOne(eOwn5,"2026-05").hiWage, 42000);
eq("負責人當月滿5人下限45800", calcOne(eOwn5,"2026-06").hiWage, 45800);
`;
eval(code + tests);
console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
