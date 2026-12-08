import { readFile } from 'node:fs/promises';
import { randomUUID, scryptSync } from 'node:crypto';
import { resolve } from 'node:path';
import { gatewayResources } from '../src/lib/gateway';
/** In-memory backend for local UI verification. Never included in production builds. */
import { commerceDemo } from './commerce-demo';
import type { ManagedUser, UserPlan } from "../src/lib/admin-users";
import type { Plugin } from "vite";
import type { IncomingMessage, ServerResponse } from "node:http";
import type {
  Chat,
  GiftCard,
  GuestConfig,
  Tier,
} from "../src/lib/types";
const models = [
  {
    id: "claude-fable-5-1",
    name: "Claude Fable 5.1",
    info: { meta: { description: "For your toughest challenges" } },
  },
  {
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    info: {
      meta: { description: "For ambitious work and thoughtful answers" },
    },
  },
  {
    id: "claude-sonnet-5",
    name: "Claude Sonnet 5",
    info: { meta: { description: "Efficient for everyday tasks" } },
  },
  {
    id: "gpt-5.5",
    name: "GPT-5.5",
    info: { meta: { description: "Reasoning, writing, and coding" } },
  },
  {
    id: "claude-haiku-4-5",
    name: "Claude Haiku 4.5",
    info: { meta: { description: "Fast answers for quick questions" } },
  },
];
const defaults: Tier[] = [
  {
    id: "free",
    name: "Free",
    description: "账号自带的基础额度。",
    price_usd: 0,
    duration_days: 36500,
    token_limit_5h: 200000,
    token_limit_week: 1000000,
    extra_usage_multiplier: 1,
    allowed_model_ids: ["claude-sonnet-5", "claude-haiku-4-5"],
    enabled: true,
    sort_order: 0,
  },
  {
    id: "pro",
    name: "Max",
    description: "适用于日常开发的订阅方案。",
    price_usd: 120,
    duration_days: 30,
    token_limit_5h: 7000000,
    token_limit_week: 35000000,
    extra_usage_multiplier: 1,
    allowed_model_ids: [],
    enabled: true,
    sort_order: 1,
  },
  {
    id: "ultra",
    name: "Ultra",
    description: "独享账户的订阅方案。",
    price_usd: 360,
    duration_days: 30,
    token_limit_5h: 20000000,
    token_limit_week: 100000000,
    extra_usage_multiplier: 1,
    allowed_model_ids: [],
    enabled: true,
    sort_order: 3,
  },
];
const previewUsers = {
  admin: {id:'demo-admin', name:'Alex', email:'admin@example.test', role:'admin'},
  reseller: {id:'demo-partner', name:'Casey', email:'partner@example.test', role:'user'},
  user: {id:'demo-user', name:'Jamie', email:'user@example.test', role:'user'},
};
const demoUser = previewUsers.admin;
export function demoBackend(): Plugin {
  return {
    name: "kividas-local-demo",
    apply: "serve",
    configureServer(server) {
      type PreviewUser = typeof demoUser;
      const sessions = new Map<string, PreviewUser>();
      const accounts = new Map<string, { user: PreviewUser; passwordHash: Buffer }>();
      function saveAccount(user: PreviewUser, password: string) {
        accounts.set(user.email, {user, passwordHash:scryptSync(password, user.id, 32)});
      }
      function startSession(user: PreviewUser) {
        const token = randomUUID();
        sessions.set('Bearer '+token, user);
        return {...user, token};
      }
      saveAccount(previewUsers.admin, 'CiciDemo-Admin');
      saveAccount(previewUsers.reseller, 'CiciDemo-Partner');
      saveAccount(previewUsers.user, 'CiciDemo-User');
      let demoUsers: ManagedUser[] = [
        {
          ...demoUser,
          created_at: 1780000000,
          last_active_at: Math.floor(Date.now() / 1000),
        },
        {
          id: "demo-jamie",
          name: "Jamie",
          email: "jamie@example.test",
          role: "user",
          created_at: 1780000500,
          last_active_at: 1789000000,
        },
        {
          id: "demo-robin",
          name: "Robin",
          email: "robin@example.test",
          role: "pending",
          created_at: 1780001000,
          last_active_at: 1789000000,
        },
        ...Array.from({ length: 84 }, (_, i) => ({
          id: `demo-member-${i + 1}`,
          name: `Member ${i + 1}`,
          email: `member${i + 1}@example.test`,
          role: "user",
          created_at: 1780002000 + i * 600,
          last_active_at: 1789000000,
        })),
      ];
      const demoPlans: Record<string, UserPlan> = {};
      const snapshot = (id: string): UserPlan =>
        demoPlans[id] ?? {
          tier: defaults[
            id === "demo-jamie" || /[05]$/.test(id) ? 1 : /7$/.test(id) ? 2 : 0
          ],
          expires_at:
            id === "demo-jamie" || /[057]$/.test(id)
              ? Math.floor(Date.now() / 1000) + 86400 * 30
              : null,
          kyber_linked: true,
          usage: {
            tp5h: { used: 180000, limit: 7000000, resetAt: new Date(Date.now() + 14460000).toISOString() },
            tpw: { used: 2100000, limit: 35000000, resetAt: new Date(Date.now() + 4 * 86400000).toISOString() },
            tpwFable: { used: 700000, limit: 7000000, resetAt: new Date(Date.now() + 4 * 86400000).toISOString() },
          },
        };
      let tiers = structuredClone(defaults),
        cards: GiftCard[] = [
          {
            code: "DEMO-7X-2026-WELCOME",
            tier_id: "pro",
            duration_days: 30,
            enabled: true,
            created_at: 1780000000,
            note: "Sample welcome gift",
          },
          {
            code: "DEMO-10X-2026-SHARED",
            tier_id: "max",
            duration_days: 30,
            enabled: true,
            redeemed_by: "sample-user",
            redeemed_at: 1780000100,
            created_at: 1780000000,
          },
          {
            code: "DEMO-7X-2026-PAUSED",
            tier_id: "pro",
            duration_days: 7,
            enabled: false,
            created_at: 1780000000,
          },
        ],
        blacklist: { ip: string; reason: string; created_at: number }[] = [];
      let guest: GuestConfig = {
        ENABLE_GUEST_ACCESS: true,
        GUEST_DAILY_LIMIT: 5,
        GUEST_ALLOWED_MODEL_IDS: ["claude-sonnet-5", "claude-haiku-4-5"],
        GUEST_BLOCKED_MODEL_IDS: [],
      };
      const weatherUrl = "https://www.weather.com.cn/weather/101280601.shtml",
        accuUrl = "https://www.accuweather.com/en/cn/shenzhen/58194/weather-forecast/58194",
        hkoUrl = "https://www.hko.gov.hk/en/wxinfo/currwx/fnd.htm";
      const searchSources = [
        {
          source: { name: "深圳天气预报 今天, Shenzhen weather today", type: "web_search" },
          document: ["深圳今天多云间晴，25–31°C。", "Shenzhen: partly sunny, high 31°C.", "未来一周以多云为主。"],
          metadata: [
            { source: weatherUrl, title: "深圳天气预报,深圳7天天气预报,深圳15天天气预报 - 中国天气网" },
            { source: accuUrl, title: "Shenzhen, Guangdong, China Weather Forecast | AccuWeather" },
            { source: weatherUrl, title: "深圳天气预报,深圳7天天气预报,深圳15天天气预报 - 中国天气网" },
          ],
        },
      ];
      const searchStatus = [
        { action: "web_search", description: "Searching the web", done: false },
        { action: "web_search_queries_generated", queries: ["深圳天气预报 今天", "Shenzhen weather today"], done: false },
        {
          action: "web_search",
          description: "Searched {{count}} sites",
          urls: [weatherUrl, accuUrl, hkoUrl],
          items: [
            { link: weatherUrl, title: "深圳天气预报,深圳7天天气预报,深圳15天天气预报 - 中国天气网", snippet: "" },
            { link: accuUrl, title: "Shenzhen, Guangdong, China Weather Forecast | AccuWeather", snippet: "" },
            { link: hkoUrl, title: "9-day Weather Forecast | Hong Kong Observatory", snippet: "" },
          ],
          done: true,
        },
        { action: "queries_generated", queries: ["深圳今天天气"], done: false },
        { action: "sources_retrieved", count: 3, done: true },
      ];
      const searchReply =
        "深圳今天多云间晴，气温 25–31°C，降水概率约 5% [1]。\n\n周末仍以多云为主，最高 30°C 左右，基本不会下雨 [1][2]。早晚体感舒适，白天注意防晒。";
      // A saved Claude chat: the model answered "hi" directly, then searched and read a page by itself.
      const found = [
        { title: "深圳天气预报,深圳7天天气预报,深圳15天天气预报 - 中国天气网", link: weatherUrl, snippet: "今天多云间晴，25–31°C。" },
        { title: "Shenzhen, Guangdong, China Weather Forecast | AccuWeather", link: accuUrl, snippet: "Partly sunny, high 31°C." },
        { title: "9-day Weather Forecast | Hong Kong Observatory", link: hkoUrl, snippet: "Mainly fine." },
      ];
      const said = (text: string) => ({ type: "message", content: [{ type: "output_text", text }] });
      const toolOutput = [
        { type: "function_call", call_id: "toolu_demo1", name: "search_web", arguments: JSON.stringify({ query: "深圳天气 今天" }), status: "completed" },
        { type: "function_call_output", call_id: "toolu_demo1", output: [{ type: "input_text", text: JSON.stringify(found) }], status: "completed" },
        { type: "function_call", call_id: "toolu_demo2", name: "fetch_url", arguments: JSON.stringify({ url: weatherUrl }), status: "completed" },
        { type: "function_call_output", call_id: "toolu_demo2", output: [{ type: "input_text", text: "深圳 今天 多云间晴 25/31℃" }], status: "completed" },
        said(searchReply),
      ];
      const toolSources = [
        {
          source: { name: "search_web", id: "search_web" },
          document: found.map((r) => `${r.title}\n${r.snippet}`),
          metadata: found.map((r) => ({ source: r.link, name: r.title, url: r.link })),
        },
        { source: { name: weatherUrl, id: weatherUrl }, document: ["深圳 今天 多云间晴 25/31℃"], metadata: [{ source: weatherUrl, name: weatherUrl, url: weatherUrl }] },
      ];
      let chats: Chat[] = [
        {
          id: "demo-search",
          title: "深圳天气",
          updated_at: 1780000100,
          chat: {
            title: "深圳天气",
            models: [models[0].id],
            messages: [
              { id: "demo-s0", role: "user", content: "hi" },
              { id: "demo-s0a", role: "assistant", content: "Hi! How can I help you today?", output: [said("Hi! How can I help you today?")] },
              { id: "demo-s1", role: "user", content: "深圳今天天气怎么样？" },
              {
                id: "demo-s2",
                role: "assistant",
                content:
                  '<details type="tool_calls" done="true" id="toolu_demo1" name="search_web">\n<summary>Tool Executed</summary>\n</details>\n' +
                  '<details type="tool_calls" done="true" id="toolu_demo2" name="fetch_url">\n<summary>Tool Executed</summary>\n</details>\n' +
                  searchReply,
                output: toolOutput,
                sources: toolSources,
              },
            ],
          },
        },
        {
          id: "demo-search-step",
          title: "深圳天气（服务器搜索）",
          updated_at: 1780000050,
          chat: {
            title: "深圳天气（服务器搜索）",
            models: [models[0].id],
            messages: [
              { id: "demo-t1", role: "user", content: "深圳今天天气怎么样？" },
              {
                id: "demo-t2",
                role: "assistant",
                content: searchReply,
                statusHistory: searchStatus,
                sources: searchSources,
              },
            ],
          },
        },
        {
          id: "demo-welcome",
          title: "A fresh perspective",
          updated_at: 1780000000,
          chat: {
            title: "A fresh perspective",
            models: [models[0].id],
            messages: [
              {
                id: "demo-m1",
                role: "user",
                content: "What can we work on together?",
              },
              {
                id: "demo-m2",
                role: "assistant",
                content:
                  "We can turn a rough idea into something useful.\n\n- **Write** something clear and thoughtful\n- **Learn** a topic step by step\n- **Build** a piece of software\n\nThis conversation is sample data in the local preview.",
              },
            ],
          },
        },
        {
          id: "demo-code",
          title: "A small idea, brought to life",
          chat: {
            title: "A small idea, brought to life",
            models: [models[0].id],
            messages: [
              {
                id: "demo-c1",
                role: "user",
                content: "Show a simple greeting in JavaScript.",
              },
              {
                id: "demo-c2",
                role: "assistant",
                content:
                  "Here is a small starting point:\n\n```javascript\nfunction greet(name) {\n  return `Hello, ${name}!`;\n}\n```",
              },
            ],
          },
        },
      ];
      let desktopKeys: any[] = [{id:'gateway-preview-key',userId:demoUser.id,label:'我的 Mac',installationId:'87faedc8-a99e-4c1a-a3ef-503627509e98',concurrentLimit:0,canReveal:true,lastRevealedAt:null,suffix:'DEMO',createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+30*86400000).toISOString(),revokedAt:null,revokeReason:null,boundAt:new Date().toISOString(),lastUsedAt:new Date().toISOString()}];
      async function handle(
        req: IncomingMessage,
        res: ServerResponse,
        next: () => void,
      ) {
        const url = new URL(req.url || "/", "http://localhost");
        if (!url.pathname.startsWith("/api/")) return next();
        const path = url.pathname,
          method = req.method || "GET";
        let data: any = {};
        if (method === "POST" || method === "PUT") {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(Buffer.from(chunk));
          try {
            data = JSON.parse(Buffer.concat(chunks).toString() || "{}");
          } catch {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                detail:
                  "File upload is available with the real backend; this local preview does not process documents.",
              }),
            );
            return;
          }
        }
        const json = (value: unknown, status = 200) => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(value));
        };
        if (path === "/api/config")
          return json({
            name: "Kividas",
            demo: true,
            features: {
              enable_guest_access: true,
                enable_kyber_auth_bridge: true,
            },
            default_models: "claude-opus-5-5",
          });
        const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
        if (path === "/api/v1/auths/signin" && method === 'POST') {
          const account = accounts.get(email);
          if (!account || typeof data.password !== 'string' || !scryptSync(data.password, account.user.id, 32).equals(account.passwordHash))
            return json({detail:'邮箱或密码不正确。'}, 401);
          return json(startSession(account.user));
        }
        // Sign-up and password reset: no email is sent here; the code is 123456.
        if (
          path === "/api/v1/auths/register/send-code" ||
          path === "/api/v1/auths/password/forgot"
        )
          return json({ success: true, expires_in_sec: 600, cooldown_sec: 60 });
        if (
          path === "/api/v1/auths/register/verify" ||
          path === "/api/v1/auths/password/reset"
        ) {
          if (data.code !== "123456")
            return json(
              { detail: "Invalid code. 4 attempt(s) remaining." },
              400,
            );
          if (path.endsWith("/verify")) {
            if (!email || typeof data.password !== 'string') return json({detail:'请填写邮箱和密码。'},400);
            if (accounts.has(email)) return json({detail:'该邮箱已注册。'},409);
            const user = {id:randomUUID(),name:data.name || email.split('@')[0],email,role:'user'};
            saveAccount(user,data.password);
            return json(startSession(user));
          }
          const account = accounts.get(email);
          if (!account || typeof data.new_password !== 'string') return json({detail:'请检查账号与新密码。'},400);
          if (Object.values(previewUsers).some(u=>u.id===account.user.id)) return json({detail:'内置演示账号使用固定的预览密码。'},400);
          saveAccount(account.user,data.new_password);
          for (const [session,owner] of sessions) if (owner.id===account.user.id) sessions.delete(session);
          return json({ success: true });
        }
        const demoUser=sessions.get(req.headers.authorization || "");
        if (!demoUser)
          return json({ detail: "Sign in to the local demo." }, 401);

        if (
          demoUser.role !== "admin" &&
          (path.startsWith("/api/v1/commerce/admin/") || path.startsWith("/api/v1/kyber/admin/") || path.startsWith("/api/v1/subscriptions/admin/") ||
            path.startsWith("/api/v1/guest/") ||
            path.startsWith("/api/v1/configs/") ||
            (path.startsWith("/api/v1/users/") &&
              ![
                "/api/v1/users/permissions",
                "/api/v1/users/user/settings",
                "/api/v1/users/user/settings/update",
              ].includes(path)) ||
            path === "/api/v1/auths/add")
        )
          return json({ detail: "Administrator access required." }, 403);
        const isPartner=demoUser.id === previewUsers.reseller.id;
        if (path==='/api/v1/commerce/reseller/me' && !isPartner) return json({is_reseller:false});
        if (path.startsWith('/api/v1/commerce/reseller/') && !isPartner) return json({detail:'需要代理商权限'},403);
        if (commerceDemo(path,url,json,method,data,demoUser.id)) return;
        if (path.startsWith('/api/v1/kyber/gateway/resources/')) {
          const resource=gatewayResources.find(r=>path.endsWith('/'+r.file));
          if (!resource) return json({detail:'资料不存在'},404);
          const bytes=await readFile(resolve(process.cwd(),'public','gateway',resource.file));
          res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'private, no-store'});
          res.end(bytes); return;
        }
        if (path === '/api/v1/kyber/admin/risk/policy' && method === 'GET') return json({enabled:true,rules:[],version:1,updatedAt:new Date().toISOString()});
        if (path === '/api/v1/kyber/admin/risk/events' || path === '/api/v1/kyber/admin/risk/overrides') return json({items:[],total:0,page:1,pageSize:20});
        const desktopMatch = /^\/api\/v1\/kyber\/admin\/users\/([^/]+)\/desktop-keys(?:\/([^/]+)\/(revoke|reveal|policy|delete))?$/.exec(path);
        if (desktopMatch) {
          const userId = decodeURIComponent(desktopMatch[1]);
          const policy = { maxActiveKeys: 1, requestsPerMinute: 120, concurrentPerKey: 0, concurrentPerUser: 0, networksPerHour: 3 };
          if (method === 'GET') return json({eligible:true, reason:null, policy, keys:desktopKeys.filter(k=>k.userId===userId)});
          if (desktopMatch[2]) {
            const key = desktopKeys.find(k=>k.id===desktopMatch[2] && k.userId===userId);
            if (!key) return json({detail:'Key not found'},404);
            if(desktopMatch[3]==='delete') {desktopKeys.splice(desktopKeys.indexOf(key),1);return json({ok:true});}
            if(desktopMatch[3]==='reveal') return json({key,token:'DEMO-ONLY-NOT-A-VALID-CREDENTIAL',gatewayUrl:'https://ai.kividas.com/api',usageUrl:'https://chat.kividas.com/'});
            if(desktopMatch[3]==='policy') {key.concurrentLimit=data.concurrentLimit; return json({ok:true});}
            key.revokedAt=new Date().toISOString();key.revokeReason='admin_revoked';return json({ok:true});
          }
          if (desktopKeys.filter(k=>k.userId===userId && !k.revokedAt).length >= 1) return json({detail:'每个订阅账号最多保留一个有效 Key'},409);
          const key={id:crypto.randomUUID(),installationId:crypto.randomUUID(),userId,label:data.label||"Claude Desktop",concurrentLimit:data.concurrentLimit??0,canReveal:true,lastRevealedAt:null,suffix:'DEMO',createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+30*86400000).toISOString(),revokedAt:null,revokeReason:null,boundAt:null,lastUsedAt:null};
          desktopKeys.unshift(key);
          return json({key,token:'DEMO-ONLY-NOT-A-VALID-CREDENTIAL',gatewayUrl:'https://ai.kividas.com/api',usageUrl:'https://chat.kividas.com/',policy});
        }
        if (path === '/api/v1/kyber/gateway' && method === 'GET') {
          return json({subscribed:true,eligible:true,canCreate:desktopKeys.filter(k=>k.userId===demoUser.id && !k.revokedAt).length<1,reason:null,keys:desktopKeys.filter(k=>k.userId===demoUser.id).map(k=>({...k,canReveal:!k.revokedAt})),policy:{maxActiveKeys:1}});
        }
        if (path === '/api/v1/kyber/gateway/keys' && method === 'POST') {
          if (desktopKeys.filter(k=>k.userId===demoUser.id && !k.revokedAt).length >= 1) return json({detail:'每个订阅账号最多保留一个有效 Key，请先停用或删除旧 Key。'},409);
          const key={id:crypto.randomUUID(),installationId:crypto.randomUUID(),userId:demoUser.id,label:data.label||'Claude Desktop',concurrentLimit:0,canReveal:true,lastRevealedAt:null,suffix:crypto.randomUUID().slice(-4),createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+30*86400000).toISOString(),revokedAt:null,revokeReason:null,boundAt:null,lastUsedAt:null};
          desktopKeys.unshift(key); return json({key});
        }
        const gatewayManage = /^\/api\/v1\/kyber\/gateway\/keys\/([^/]+)\/(revoke|delete)$/.exec(path);
        if (gatewayManage && method === 'POST') {
          const key = desktopKeys.find(k=>k.id===decodeURIComponent(gatewayManage[1]) && k.userId===demoUser.id);
          if (!key) return json({detail:'Key not found'},404);
          if (gatewayManage[2]==='delete') desktopKeys.splice(desktopKeys.indexOf(key),1);
          else { key.revokedAt=new Date().toISOString(); key.revokeReason='user_revoked'; }
          return json({ok:true});
        }
        const gatewayDownload = /^\/api\/v1\/kyber\/gateway\/keys\/([^/]+)\/download$/.exec(path);
        if (gatewayDownload && method === 'POST') {
          const key = desktopKeys.find(k=>k.id===decodeURIComponent(gatewayDownload[1]) && k.userId===demoUser.id && !k.revokedAt);
          return key ? json({key,token:'DEMO-ONLY-NOT-A-VALID-CREDENTIAL',gatewayUrl:'https://ai.kividas.com/api',usageUrl:'https://chat.kividas.com/'}) : json({detail:'Key not found'},404);
        }
        if (path === "/api/v1/auths/") return json(demoUser);
        if (path === "/api/v1/auths/signout") {
          sessions.delete(req.headers.authorization || "");
          return json({ status: true });
        }
        if (path === "/api/models") return json({ data: models });
        if (path === "/api/v1/kyber/usage/limits")
          return json({ linked: true, tp5h: { used: 140000, limit: 7000000, resetAt: Date.now() + 4 * 3600000 }, tpw: { used: 1400000, limit: 35000000, resetAt: Date.now() + 5 * 86400000 }, tpwFable: { used: 875000, limit: 17500000, resetAt: Date.now() + 5 * 86400000 }, sharedAccount: { seats: 2, stale: false, observedAt: new Date().toISOString(), fiveHour: { usedPercent: 17, resetsAt: new Date(Date.now() + 4 * 3600000).toISOString() }, sevenDay: { usedPercent: 25, resetsAt: new Date(Date.now() + 5 * 86400000).toISOString() } } });
        // Paid tiers carry stock like the real backend so the purchase buttons can be exercised in preview.
        if (path === "/api/v1/subscriptions/tiers") return json(tiers.filter((t) => t.enabled).map((t) => t.price_usd > 0 ? { ...t, remaining: 2, can_purchase: true } : t));
        const planModels = path.match(/^\/api\/v1\/subscriptions\/tiers\/([^/]+)\/models$/);
        if (planModels) {
          const plan = tiers.find((t) => t.id === decodeURIComponent(planModels[1]));
          return plan ? json({ models: models.filter((m) => !plan.allowed_model_ids.length || plan.allowed_model_ids.includes(m.id)) }) : json({ detail: "Plan not found" }, 404);
        }
        if (path === "/api/v1/subscriptions/me")
          return json({ tier: tiers[1], expires_at: Math.floor(Date.now() / 1000) + 30 * 86400, subscription: { id: "preview-sub-"+demoUser.id, tier_id: "pro" } });
        if (path === "/api/v1/subscriptions/redeem")
          return json({ success: true });
        if (path === "/api/v1/users/") {
          const q = (url.searchParams.get("query") || "").toLowerCase();
          const key = url.searchParams.get("order_by") || "created_at",
            sign = url.searchParams.get("direction") === "desc" ? -1 : 1;
          const found = demoUsers
            .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q))
            .filter(
              (u) =>
                !url.searchParams.get("plan") ||
                (snapshot(u.id).tier?.id || "free") === url.searchParams.get("plan"),
            )
            .sort(
              (a, b) =>
                String((a as any)[key]).localeCompare(
                  String((b as any)[key]),
                  undefined,
                  { numeric: true },
                ) * sign,
            );
          const page = Number(url.searchParams.get("page") || 1),
            limit = Number(url.searchParams.get("limit") || 30);
          return json({
            users: found.slice((page - 1) * limit, page * limit),
            total: found.length,
          });
        }
        if (path === "/api/v1/auths/add") {
          const created = {
            id: crypto.randomUUID(),
            name: data.name,
            email: data.email,
            role: data.role,
            created_at: Math.floor(Date.now() / 1000),
          };
          demoUsers.push(created);
          return json(created);
        }
        if (path === "/api/v1/subscriptions/admin/users/overview")
          return json({
            users: Object.fromEntries(
              data.user_ids.map((id: string) => [id, snapshot(id)]),
            ),
          });
        const userAction =
          /^\/api\/v1\/users\/([^/]+)(?:\/(update|ban|preview))?$/.exec(path);
        if (userAction) {
          const id = decodeURIComponent(userAction[1]);
          const u = demoUsers.find((u) => u.id === id);
          if (!u) return json({ detail: "User not found" }, 404);
          if (userAction[2] === "preview")
            return json({
              groups: [],
              models: { items: models, total: models.length },
              knowledge: { items: [], total: 0 },
              tools: { items: [], total: 0 },
            });
          if (userAction[2] === "update") {
            const { password, ...fields } = data;
            Object.assign(u, fields);
            return json(u);
          }
          if (userAction[2] === "ban") {
            if (u.role === "admin")
              return json({ detail: "Admin accounts cannot be banned" }, 403);
            u.role = data.banned ? "pending" : "user";
            u.info = data.banned
              ? {
                  banned_at: Math.floor(Date.now() / 1000),
                  ban_reason: data.reason,
                }
              : {};
            return json(u);
          }
          if (method === "DELETE") {
            demoUsers = demoUsers.filter((u) => u.id !== id);
            return json(true);
          }
        }
        const planAction =
          /^\/api\/v1\/subscriptions\/admin\/users\/([^/]+)\/(subscription|usage\/reset)$/.exec(
            path,
          );
        if (planAction) {
          const id = decodeURIComponent(planAction[1]);
          const p = structuredClone(snapshot(id));
          if (planAction[2] === "subscription") {
            const tier = tiers.find(
              (t) => t.id === (method === "DELETE" ? "free" : data.tier_id),
            );
            p.tier = tier;
            p.expires_at =
              tier?.id === "free"
                ? null
                : data.expires_at ||
                  Math.floor(Date.now() / 1000) +
                    (tier?.duration_days || 30) * 86400;
            p.rate_limits_synced = true;
            p.token_billing_enabled = true;
          } else
            for (const w of data.windows || ["5h", "week"]) {
              if (w === "5h" && p.usage?.tp5h) p.usage.tp5h.used = 0;
              if (w === "week" && p.usage?.tpw) p.usage.tpw.used = 0;
              if ((w === "week" || w === "fable") && p.usage?.tpwFable)
                p.usage.tpwFable.used = 0;
            }
          demoPlans[id] = p;
          return json(p);
        }
        if (demoUser.role === "admin" && path.startsWith("/api/v1/chats/list/user/"))
          return json(
            Number(url.searchParams.get("page") || 1) > 1
              ? []
              : chats.filter((c) =>
                  c.title
                    .toLowerCase()
                    .includes(
                      (url.searchParams.get("query") || "").toLowerCase(),
                    ),
                ),
          );
        if (path === "/api/v1/subscriptions/admin/models") return json(models);
        if (path === "/api/v1/subscriptions/admin/seed") {
          tiers = structuredClone(defaults);
          return json(tiers);
        }
        if (path === "/api/v1/subscriptions/admin/tiers") {
          if (method === "POST" || method === "PUT") {
            tiers = [...tiers.filter((t) => t.id !== data.id), data];
            return json(data);
          }
          return json(tiers);
        }
        if (
          path.startsWith("/api/v1/subscriptions/admin/tiers/") &&
          method === "DELETE"
        ) {
          const id = decodeURIComponent(path.split("/").pop()!);
          if (id === "free")
            return json({ detail: "The free plan cannot be deleted." }, 400);
          tiers = tiers.filter((t) => t.id !== id);
          return json({ success: true });
        }
        if (path === "/api/v1/subscriptions/admin/gift-cards") {
          if (method === "POST" || method === "PUT") {
            const batch = crypto.randomUUID();
            const created: GiftCard[] = Array.from(
              { length: data.count },
              () => ({
                code: `DEMO-${crypto.randomUUID().slice(0, 18).toUpperCase()}`,
                tier_id: data.tier_id,
                duration_days:
                  data.duration_days ||
                  tiers.find((t) => t.id === data.tier_id)?.duration_days ||
                  30,
                enabled: true,
                note: data.note,
                batch_id: batch,
                created_at: Math.floor(Date.now() / 1000),
              }),
            );
            cards.unshift(...created);
            return json(created);
          }
          const status = url.searchParams.get("status_filter"),
            search = (url.searchParams.get("search") || "")
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, "");
          return json({
            cards: cards.filter(
              (c) =>
                (!status ||
                  status === "all" ||
                  (status === "available" && c.enabled && !c.redeemed_by) ||
                  (status === "redeemed" && !!c.redeemed_by) ||
                  (status === "disabled" && !c.enabled)) &&
                c.code.replace(/[^A-Z0-9]/g, "").includes(search),
            ),
            counts: {
              total: cards.length,
              available: cards.filter((c) => c.enabled && !c.redeemed_by)
                .length,
              redeemed: cards.filter((c) => c.redeemed_by).length,
              disabled: cards.filter((c) => !c.enabled).length,
            },
          });
        }
        if (path.startsWith("/api/v1/subscriptions/admin/gift-cards/")) {
          const bits = path.split("/"),
            code = decodeURIComponent(bits[6]),
            c = cards.find((c) => c.code === code);
          if (!c) return json({ detail: "Gift card not found" }, 404);
          if (method === "DELETE") cards = cards.filter((c) => c.code !== code);
          else if (bits[7] === "status") c.enabled = data.enabled;
          else if (bits[7] === "invalidate") c.enabled = false;
          return json(c);
        }
        if (path === "/api/v1/guest/config") {
          if (method === "POST" || method === "PUT") guest = data;
          return json(guest);
        }
        if (path === "/api/v1/guest/blacklist") {
          if (method === "POST" || method === "PUT") {
            const entry = {
              ...data,
              created_at: Math.floor(Date.now() / 1000),
            };
            blacklist = [...blacklist.filter((x) => x.ip !== entry.ip), entry];
            return json(entry);
          }
          return json(blacklist);
        }
        if (
          path.startsWith("/api/v1/guest/blacklist/") &&
          method === "DELETE"
        ) {
          blacklist = blacklist.filter(
            (b) => b.ip !== decodeURIComponent(path.split("/").pop()!),
          );
          return json({ success: true });
        }
        if (demoUser.role === "admin" && path.startsWith("/api/v1/chats/")) {
          const id = path.split("/").pop(),
            c = chats.find((c) => c.id === id);
          if (!c) return json({ detail: "Conversation not found" }, 404);
          if (method === "POST" || method === "PUT") {
            c.chat = { ...c.chat, ...data.chat };
            c.title = data.chat.title || c.title;
          }
          if (method === "DELETE") {
            chats = chats.filter((chat) => chat.id !== id);
            return json(true);
          }
          return json(c);
        }
        return json({ detail: `No demo fixture for ${method} ${path}` }, 404);
      }
      server.middlewares.use((req, res, next) => {
        void handle(req, res, next).catch(() => {
          res.statusCode = 500;
          res.end(JSON.stringify({ detail: "Local demo error" }));
        });
      });
    },
  };
}
