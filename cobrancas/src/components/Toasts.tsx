import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";

export function Toasts() {
  const [items, setItems] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    const onToast = (e: Event) => {
      const id = Date.now() + Math.random();
      setItems((xs) => [...xs, { id, text: (e as CustomEvent<string>).detail }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 5000);
    };
    window.addEventListener("app-toast", onToast);
    return () => window.removeEventListener("app-toast", onToast);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex flex-col items-center gap-2 px-4 sm:bottom-6">
      {items.map((t) => (
        <div key={t.id} role="status" className="max-w-md rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function DemoBanner() {
  async function reset() {
    const { resetDemo } = await import("../demo/api.ts");
    resetDemo();
    window.location.reload();
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100 px-4 py-2 text-sm text-amber-900">
      <span>
        <b>Demonstração.</b> Clientes e valores são de exemplo, e nenhuma mensagem é enviada de verdade.
      </span>
      <button className="btn-ghost py-1" onClick={reset}>
        <RotateCcw size={14} /> Recomeçar exemplo
      </button>
    </div>
  );
}
