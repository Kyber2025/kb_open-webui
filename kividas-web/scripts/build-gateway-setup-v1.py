from pathlib import Path
import hashlib,re,shutil,zipfile,json

root=Path(__file__).resolve().parent
workspace=root.parent
readme='''Kividas 一键配置 · V1.3（2026-12-21 隐私更新）
初始化接入配置 · 用量 MCP · 隐私增强 · 主对话 1 小时缓存

开始使用
1. 完整解压，保留同文件夹内全部文件。先保存任务，完全退出 Claude，并结束 CLI 会话。
2. Windows 双击“配置Windows.cmd”；Mac 参照“Mac启动说明.txt”运行“配置Mac.sh”。
3. 默认选择“一键配置 · 桌面端与 CLI”，也可仅配置其中一个客户端。
4. 读取原客户接入资料 TXT，或填写配套 Gateway API key 与安装识别码。
5. 一次完成接入初始化、用量 MCP、遥测和主对话 1 小时缓存设置；重新打开客户端并新建会话。

已配置用户如何更新
已接入 V1.2 的用户可直接选择“升级至 V1.3（无需 Key）”。此操作读取当前选中的 Kividas 配置，保留凭据、安装识别码和功能选择，不发起联网验证。
升级会同步当前 Kividas 桌面配置和已接入的 CLI 的版本标识。找不到安装识别码或使用更早版本时，请用原接入资料完成一键配置，无需重新生成有效的 Key。恢复旧版备份后需要重新升级才能使用网关推理。
只使用 Code 时，可选择“升级至 V1.3 · 仅保留 Code”。此操作会在当前 Kividas 桌面配置中关闭聊天和 Cowork 入口，减少远程设备注册的使用场景。新用户请先完成接入再选此项。需保留聊天或 Cowork 时请选择普通隐私更新。
配置完成后完全退出并重启客户端，再新建会话。
项目、历史记录和其他 MCP 保留。配置会先备份，需要撤销时从菜单选择“恢复上一次配置”。

菜单
- 一键配置 · 桌面端与 CLI（默认）
- 仅配置桌面端
- 仅配置 CLI
- 恢复上一次配置
- 升级至 V1.3（无需 Key）
- 升级至 V1.3 · 仅保留 Code（关闭聊天和 Cowork）

需要限制官方直连时
网关只能处理经过网关的请求。仅保留 Code 不会撤销已经登记的设备，也不能阻止其他账号、进程或插件联网。
标准版仍可能从 downloads.claude.ai 下载 Code 和工作空间组件，下载服务可见该连接的公网出口 IP。
如需避免这类终端直连，请由管理员在联网机器上获取官方离线安装包，按平台分发并安排后续安全更新。不要在受限终端上直接下载。
使用 Desktop 19.28495.1 或更新的离线版，保留关闭自动更新和官方模型目录的配置。确认使用第三方网关模式。可选服务和外部工具仍需单独管理。
官方离线安装说明 https://claude.com/docs/third-party/claude-desktop/offline-installation
官方网络说明 https://claude.com/docs/third-party/claude-desktop/telemetry

初始化会做什么
- 先备份，再重建选定客户端的网关地址、认证和自定义请求头。
- CLI 清理旧认证帮助程序、强制登录设置、旧 provider 选择和旧模型覆盖。
- 自定义请求头重新建立，只保留本次接入所需的安装识别码及 v1.3 配置标识；这些内部请求头不会转发给上游。
- 安装识别码沿用原配套值，不随机生成或更换；不要在其他设备复用。
- 配置远程 kividas-usage MCP，保留其他 MCP；旧的同名本地/远程用量配置会合并。
- 关闭遥测、错误和 OpenTelemetry 导出（含主机 ID）。
- 停止自动更新、官方模型目录、WebFetch 官方域名预检、官方插件市场自动添加/后台更新，以及官方账号 MCP 发现。
- 桌面停用内置浏览器、图标/Artifact/MCP 小组件联网预览；保留网关模型发现和本地已配置的 MCP。清除旧配置中无效的 Claude in Chrome 本地设置，避免客户端警告；该功能的组织策略由官方控制平面管理。
- 将 Code 主对话提示缓存设为 1 小时，修正强制 5 分钟的覆盖项；不设置子代理缓存时长，沿用客户端默认（通常 5 分钟）或用户已有设置。

会保留什么
项目文件、CLAUDE.md、其他 Markdown、记忆、聊天历史、原权限规则、hooks、插件和其他 MCP 均保留。
企业代理和证书设置不自动删除。损坏 JSON、企业托管策略或自定义配置目录会停止自动配置。
工具不读取 Mac 钥匙串，不要求管理员密码，也不安装或更新 Claude。

验证与恢复
首次接入会验证用量服务的连接。仅更新隐私设置时只回读本地配置，无法确认实际网络流量。
完成后新建会话并发送一条消息。CLI 可用 /status 检查连接，再请求“查询我的 Kividas 用量”。
首次使用 MCP 时按客户端提示授权。用量 MCP 适用于 CLI / Code 本地会话。
重复运行不会创建重复配置；写入失败会回滚。恢复遇到后续修改会停止，避免覆盖新更改。
再次运行并选择“恢复上一次配置”，可撤销最后一批配置。
Mac 备份：~/Library/Application Support/KividasSetup/backups/
Windows 备份：%LOCALAPPDATA%\\KividasSetup\\backups\\
备份和配置文件可能含凭据，仅保存在本机并限制访问，请勿分享。

关于官方账号和全局配置
CLI 使用 ~/.claude/settings.json；官方 Desktop 的 Code 会话也可能读取这份全局配置。
本工具按选择配置 Kividas 接入，不提供官方账号与网关的完全隔离环境。
需要两种模式共存时，请先确认配置作用域；恢复上一次配置不一定等于切回官方账号。
桌面端启用 ToolSearch。共享 Code 配置写入 promptCacheTtl=1h 和 CLAUDE_CODE_PROMPT_CACHE_TTL=1h，并清除强制 5 分钟的覆盖效果；主对话由客户端生成 1 小时缓存请求；隐私处理保留消息、工具、缓存设置和会话引用。子代理及后台任务不强制改为 1 小时。
这些设置适用于支持上述选项的 Claude Code / Desktop Code；纯桌面聊天或其他 API 客户端不在此范围。项目或企业管理策略、自定义启动程序仍可能覆盖设置；若仍出现 5 分钟缓存，请保留脱敏用量记录联系服务方。
1 小时缓存写入成本高于 5 分钟，但可减少长间隔后的重复写入；不保证每次都命中或总用量一定减少。
Windows 配置失败时会显示失败步骤、目标位置和原因；自动恢复失败时会列出对应项目。重新配置后需完全重启客户端并新建会话，旧会话的本地设置不会因服务器发布自动更新。
CLI 和桌面加入第一方地址兼容设置，这不会建立官方订阅登录，也不保证具备全部订阅功能。
Mac 使用系统登录任务设置桌面启动环境，Windows 使用用户环境变量；恢复功能同时恢复此前启动环境和桌面模式。无需安装常驻辅助软件。
隐私设置的影响与边界
自动更新关闭后需要手动安装新版；关闭官方模型目录后使用内置目录，新模型的说明或 effort 选项可能需要更新客户端。网关模型列表和排序保持不变。
WebFetch 不再查询官方域名安全列表，仍保留已有工具权限规则；需要域名限制时通过 WebFetch(domain:...) 规则控制。
内置浏览器和部分在线预览停用后不能使用对应功能。已安装的插件、其他 MCP 和工具可能自行联网，Git/终端命令也能访问网络。
Code/VM 运行组件下载仍可能访问 downloads.claude.ai；完全限制直连需要离线组件及组织网络代理/出口控制。此工具不安装全局网络代理。
模型请求中的提示、文件路径、工具输入输出仍是业务内容；不会全局替换其中的用户名、IP 或设备字段，以免破坏任务。
这些配置不保证匿名或所有客户端版本均无直连；服务方仍能看到用户连接网关时的出口 IP，并执行认证、设备绑定和限流。
初始化是配置维护，不是解除账号限制或保证不会封号的措施。

服务与教程
用量服务：https://ai.kividas.com/api/mcp/usage
教程：https://ai.kividas.com/api/mcp/usage/guide
下载页面：https://chat.kividas.com/code
'''
mac='''Mac 启动说明 · V1.3

1. 完整解压工具，打开“终端”。
2. 输入 /bin/bash 和一个空格。
3. 将同文件夹内的“配置Mac.sh”拖入终端，再回车。
4. 首次配置时，选择配置范围并导入原接入 TXT。已接入 V1.2 可选择“升级至 V1.3（无需 Key）”。只用 Code 的用户可选择“仅保留 Code”，这会关闭聊天和 Cowork 入口。
5. 重新打开 Claude / CLI 并新建会话。

无需 sudo、管理员密码或钥匙串密码。
请保留 core.js、mac.js 与入口脚本在同一文件夹。
运行前保存任务并退出 Claude；需要撤销时选择“恢复上一次配置”。
SHA256SUMS.txt 可核对文件完整性。
'''
results=[]
code_files=['core.js','mac.js','windows.ps1','配置Mac.sh','配置Windows.cmd']
package_files=code_files+['使用说明.txt','Mac启动说明.txt','SHA256SUMS.txt']
for reseller in (False,True):
    dest=workspace/'dist-setup'/'v1.3'/('reseller' if reseller else 'direct')/'Kividas一键配置'
    dest.mkdir(parents=True,exist_ok=True)
    for name in code_files:
        shutil.copyfile(root/'gateway-setup-v1'/name,dest/name)
    (dest/'配置Mac.sh').chmod(0o755)
    for name,body in [('使用说明.txt',readme),('Mac启动说明.txt',mac)]:
        if reseller:body=body.replace('https://chat.kividas.com','https://proxy.kividas.com')
        (dest/name).write_bytes(('\ufeff'+body.replace('\n','\r\n')).encode())
    sums=''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in sorted(dest/name for name in package_files if name!='SHA256SUMS.txt'))
    (dest/'SHA256SUMS.txt').write_text(sums)
    out=workspace/'public/gateway'/('reseller' if reseller else '')/'kividas-gateway-setup-v1.3.zip'
    out.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
        for p in sorted(dest/name for name in package_files):
            data=p.read_bytes()
            assert not re.search(rb'sk-kiv-desktop-[A-Za-z0-9_-]{40,128}',data),'Credential-like literal in package'
            entry=zipfile.ZipInfo('Kividas一键配置/'+p.name,(2026,12,21,13,0,0));entry.create_system=3
            entry.external_attr=((0o100755 if p.suffix=='.sh' else 0o100644)<<16);entry.compress_type=zipfile.ZIP_DEFLATED
            archive.writestr(entry,data)
    with zipfile.ZipFile(out) as archive:
        assert archive.testzip() is None
        assert set(archive.namelist())=={'Kividas一键配置/'+name for name in package_files}
        for line in sums.splitlines():
            digest,name=line.split('  ',1)
            assert hashlib.sha256(archive.read('Kividas一键配置/'+name)).hexdigest()==digest
    results.append({'file':str(out),'bytes':out.stat().st_size,'sha256':hashlib.sha256(out.read_bytes()).hexdigest()})
(workspace/'dist-setup/v1.3-packages.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
for item in results:print(json.dumps(item,ensure_ascii=False))
