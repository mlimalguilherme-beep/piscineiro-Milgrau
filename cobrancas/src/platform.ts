/** true na versão de demonstração (sem servidor, dados de exemplo no navegador). */
export const IS_DEMO = import.meta.env.MODE === "demo";

export function toast(text: string): void {
  window.dispatchEvent(new CustomEvent("app-toast", { detail: text }));
}

export function confirmAction(message: string): boolean {
  // A demonstração roda num ambiente que bloqueia janelas de confirmação.
  return IS_DEMO ? true : window.confirm(message);
}

/** Abre o WhatsApp com a mensagem pronta (na demonstração, só avisa). */
export function openWhatsApp(url: string, preOpened?: Window | null): void {
  if (IS_DEMO) {
    toast("Na versão instalada, aqui abre o WhatsApp com a mensagem pronta. Na demonstração, ela foi marcada como enviada.");
    return;
  }
  if (preOpened) preOpened.location.href = url;
  else window.open(url, "_blank", "noopener");
}

export function copyText(text: string): void {
  navigator.clipboard
    .writeText(text)
    .then(() => toast("Link copiado."))
    .catch(() => toast(`Não foi possível copiar. Link: ${text}`));
}
