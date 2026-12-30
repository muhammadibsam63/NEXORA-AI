import { chromium } from "playwright-core";
import fs from "node:fs";
const BASE="http://localhost:3417", OUT="/home/hatch/workspace/nexora-ai-screenshots";
fs.mkdirSync(OUT,{recursive:true});
const pwCache=[]; try{for(const d of fs.readdirSync(process.env.HOME+"/.cache/ms-playwright"))pwCache.push(`${process.env.HOME}/.cache/ms-playwright/${d}/chrome-headless-shell-linux64/chrome-headless-shell`);}catch{}
const exe=[process.env.CHROMIUM_PATH,...pwCache,"/usr/bin/chromium"].find(p=>p&&fs.existsSync(p));
const browser=await chromium.launch({executablePath:exe,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const errors=[];
for(const width of [1440,390]){
  const ctx=await browser.newContext({viewport:{width,height:width>768?900:844}});
  const page=await ctx.newPage();
  page.on("pageerror",e=>errors.push(String(e)));
  await page.goto(BASE+"/login",{waitUntil:"networkidle"});
  await page.waitForTimeout(1200);
  console.log(width,"forgot link visible:",await page.getByRole("button",{name:"Forgot password?"}).isVisible().catch(()=>false));
  await page.screenshot({path:`${OUT}/login-r5-${width}.png`});
  await page.getByRole("button",{name:"Forgot password?"}).click();
  await page.waitForTimeout(900);
  console.log(width,"url after forgot click:",page.url());
  await page.screenshot({path:`${OUT}/forgot-r5-${width}.png`});
  await page.fill("#auth-email","muhammadibsam63@gmail.com");
  await page.getByRole("button",{name:/Send reset code/}).click();
  await page.waitForTimeout(1500);
  const body=await page.locator("body").innerText();
  console.log(width,"after send (local, no email config):",/not configured/.test(body)?"honest not-configured shown":"OTHER: "+body.slice(0,200));
  await page.screenshot({path:`${OUT}/forgot-sent-r5-${width}.png`});
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  console.log(width,"h-overflow:",overflow);
  await ctx.close();
}
// settings security change-password (account session)
const ctx=await browser.newContext({viewport:{width:1440,height:900}});
const page=await ctx.newPage();
page.on("pageerror",e=>errors.push(String(e)));
await page.goto(BASE+"/signup",{waitUntil:"networkidle"});
await page.waitForTimeout(800);
await page.fill("#auth-name","Shot Tester");
await page.fill("#auth-email",`nexora.shot.${Date.now()}@gmail.com`);
await page.fill("#auth-password","secret6");
await page.fill("#auth-confirm","secret6");
await page.getByRole("button",{name:/Create account/}).click();
await page.waitForTimeout(2000);
// verify modal may auto-open; close it
await page.keyboard.press("Escape").catch(()=>{});
const closeBtn=page.getByRole("button",{name:"Close"});
if(await closeBtn.isVisible().catch(()=>false)) await closeBtn.click();
await page.goto(BASE+"/settings",{waitUntil:"networkidle"});
await page.waitForTimeout(1200);
await page.getByRole("button",{name:/Security/}).first().click();
await page.waitForTimeout(600);
console.log("change password form visible:",await page.locator("#pw-current").isVisible().catch(()=>false));
await page.screenshot({path:`${OUT}/settings-security-r5-1440.png`});
console.log("page errors:",errors.length,errors.slice(0,3));
await browser.close();
