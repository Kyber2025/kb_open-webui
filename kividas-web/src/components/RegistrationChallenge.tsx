import { useEffect, useRef, useState } from "react";

// Public widget identifier only. The Siteverify secret stays on the gateway.
const sitekey = "0x4AAAAAAGwbR0p6OtafbnuK";
type Turnstile = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
const api = () => (window as Window & {turnstile?: Turnstile}).turnstile;
let loader: Promise<Turnstile> | undefined;

function load(): Promise<Turnstile> {
  if (api()) return Promise.resolve(api()!);
  if (loader) return loader;
  loader = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      window.clearTimeout(timer);
      script.remove();
      loader = undefined;
      reject(new Error("Verification unavailable"));
    };
    const timer = window.setTimeout(fail, 15000);
    script.async = true;
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.addEventListener("load", () => {
      window.clearTimeout(timer);
      if (api()) resolve(api()!);
      else fail();
    }, {once: true});
    script.addEventListener("error", fail, {once: true});
    document.head.appendChild(script);
  });
  return loader;
}

export function RegistrationChallenge({onToken}: {onToken: (s: string) => void}) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const zh = navigator.language.toLowerCase().startsWith("zh");
  useEffect(() => {
    let active = true;
    let widget: string | undefined;
    const clear = () => { if (active) onToken(""); };
    const fail = () => { if (active) { clear(); setFailed(true); } };
    clear();
    load().then(client => {
      if (!active || !box.current) return;
      widget = client.render(box.current, {
        sitekey, action: "register", theme: "auto", size: "flexible",
        callback: (t: string) => { if (active) { setFailed(false); onToken(t); } },
        "expired-callback": clear, "timeout-callback": fail, "error-callback": fail,
        "refresh-expired": "auto", "response-field": false,
      });
    }).catch(fail);
    return () => {
      active = false;
      if (widget !== undefined) api()?.remove(widget);
      onToken("");
    };
  }, [onToken, retry]);
  return <div>
    <div ref={box} style={{minHeight: 65}} />
    {failed && <div role="alert">
      {zh ? "安全验证加载失败。" : "Unable to load verification. "}
      <button type="button" onClick={() => {setFailed(false); setRetry(n => n + 1);}}>
        {zh ? "重新验证" : "Retry verification"}
      </button>
    </div>}
  </div>;
}
