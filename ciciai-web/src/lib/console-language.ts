import { useEffect, useState } from 'react';

export type ConsoleLanguage = 'en' | 'zh-CN';
const preferenceKey = 'ciciai.language';

function preferredLanguage(): ConsoleLanguage {
  try {
    const saved = localStorage.getItem(preferenceKey);
    if (saved === 'en' || saved === 'zh-CN') return saved;
  } catch { /* Fall back to browser preferences when storage is unavailable. */ }
  const supported = (navigator.languages?.length ? navigator.languages : [navigator.language])
    .find(language => /^(en|zh)(-|$)/i.test(language));
  return supported?.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function useLanguagePreference() {
  const [language, setLanguage] = useState(preferredLanguage);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === preferenceKey || event.key === null) setLanguage(preferredLanguage());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function selectLanguage(next: ConsoleLanguage) {
    setLanguage(next);
    try { localStorage.setItem(preferenceKey, next); }
    catch { /* The selection still applies for this visit. */ }
  }
  return { language, selectLanguage };
}

const english = {
  home: 'ciciai.ai home', preview: 'Local preview', account: 'Account', accountMenu: 'Account menu',
  accountNavigation: 'Account navigation', admin: 'Administrator', reseller: 'Reseller', member: 'Member',
  pending: 'Pending approval', adminPanel: 'Admin panel', resellerManagement: 'Reseller management',
  subscription: 'My subscription', usage: 'Subscription usage', signIn: 'Sign in', signOut: 'Sign out',
  setup: 'Gateway setup', introduction: 'Use your subscription with Claude Desktop and the Claude Code CLI.',
  credentials: 'Manage credentials', viewSubscription: 'View subscription', accountStatus: 'Gateway account status',
  currentPlan: 'Current plan', activeKeys: 'Active keys', free: 'Free', noPlan: 'No subscription',
  signedOut: 'Signed out', expired: 'Expired', validUntil: 'Valid until', viewUsage: 'View usage',
  planUsage: 'Plan usage limits', seeAll: 'See all', fiveHour: '5-hour limit', weeklyAll: 'Weekly · all models', weeklyFable: 'Weekly · Fable',
  seatAllowance: 'Seat allowance', unlimited: 'Unlimited', unavailable: 'Unavailable', awaitingReset: 'Awaiting reset',
  usageUnavailable: 'Usage is temporarily unavailable.', unlinkedUsage: 'No usage account is linked.', lastReading: 'Showing the last available reading.',
  loading: 'Loading…', loadingConsole: 'Loading your console…', awaitingApproval: 'Your account is awaiting approval.',
  resellerError: 'Could not load reseller access. ', retry: 'Try again',
  downloads: 'Download Center', downloading: 'Downloading…', toolNotes: 'Setup tool notes',
  setupNotice: 'Gateway requires V1.3. On V1.2, quit Claude and CLI, then choose 升级至 V1.3（无需 Key） in the setup tool.',
  toolHelp: 'Quit Claude and CLI first. For V1.2, select 升级至 V1.3（无需 Key） to keep your key and installation ID. For new or older setups, import the connection TXT. Code-only disables Chat and Cowork. Restart after setup. Updates are manual. Standard installs may still download components directly.',
  guide: 'Setup Guide', platform: 'Client platform', getCredentials: 'Get your credentials',
  credentialsHelp: 'Choose “Manage credentials” to download the TXT file for this device. Generate a key first if this is your first setup.',
  restart: 'Restart Claude Desktop', newCli: 'Start a new CLI session',
};
const chinese: typeof english = {
  home: 'ciciai.ai 首页', preview: '本地预览', account: '账户', accountMenu: '账户菜单',
  accountNavigation: '账户导航', admin: '管理员', reseller: '代理商', member: '普通用户',
  pending: '待审核', adminPanel: '管理员面板', resellerManagement: '代理管理',
  subscription: '我的订阅', usage: '订阅用量', signIn: '登录', signOut: '退出登录',
  setup: '网关配置', introduction: '使用你的订阅，连接 Claude 桌面端与 Claude Code CLI。',
  credentials: '管理接入资料', viewSubscription: '查看订阅', accountStatus: '网关账户状态',
  currentPlan: '当前订阅', activeKeys: '有效密钥', free: '免费版', noPlan: '暂无订阅',
  signedOut: '待登录', expired: '到期于', validUntil: '有效至', viewUsage: '查看订阅用量',
  planUsage: '套餐用量', seeAll: '查看全部', fiveHour: '5 小时额度', weeklyAll: '每周 · 全部模型', weeklyFable: '每周 · Fable',
  seatAllowance: '席位额度', unlimited: '不限量', unavailable: '暂无数据', awaitingReset: '等待重置',
  usageUnavailable: '暂时无法读取用量。', unlinkedUsage: '此账号尚未绑定用量账户。', lastReading: '当前显示最近一次可用的用量记录。',
  loading: '加载中…', loadingConsole: '正在打开控制台…', awaitingApproval: '账号正在等待审核。',
  resellerError: '代理权限读取失败：', retry: '重试',
  downloads: '下载中心', downloading: '正在下载…', toolNotes: '配置工具使用说明',
  setupNotice: '网关最低配置为 V1.3。V1.2 用户请退出 Claude 和 CLI，运行配置工具并选择“升级至 V1.3（无需 Key）”。',
  toolHelp: '保存任务并完全退出 Claude 和 CLI。V1.2 用户选择“升级至 V1.3（无需 Key）”，沿用原 Key 和安装识别码。首次使用或更早版本请导入接入资料 TXT。选择“仅保留 Code”会关闭聊天和 Cowork。工具会先备份，完成后请重启并新建会话。后续需手动更新，标准版仍可能直连下载组件。',
  guide: '接入指南', platform: '客户端平台', getCredentials: '获取接入资料',
  credentialsHelp: '点击上方的「管理接入资料」，下载这台设备的客户资料 TXT。首次接入请先生成密钥。',
  restart: '重启客户端', newCli: '启动新的 CLI 会话',
};
export const consoleText = { en: english, 'zh-CN': chinese };
