"use client";

/**
 * Ventana para crear el usuario de un empleado (o cambiarle la contraseña).
 * Con ese usuario el empleado entra desde su celular a /marcar.
 */

import { useState } from "react";
import { CheckCircle2, Copy, KeyRound, Loader2, X } from "lucide-react";
import { normalizarUsuario } from "@/lib/usuarios";

interface Props {
  empleado: { id: string; full_name: string; username?: string | null };
  onClose: () => void;
  onSaved: () => void;
}

export function CuentaEmpleadoModal({ empleado, onClose, onSaved }: Props) {
  const tieneCuenta = Boolean(empleado.username);
  const [usuario, setUsuario] = useState(empleado.username ?? normalizarUsuario(empleado.full_name.split(" ")[0]));
  const [password, setPassword] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<{ usuario: string; password: string } | null>(null);
  const [copiado, setCopiado] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`/api/employees/${empleado.id}/cuenta`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario, password }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setListo({ usuario: json.usuario, password });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  // Texto listo para mandarle al empleado por WhatsApp
  const instrucciones = listo
    ? `Hola ${empleado.full_name.split(" ")[0]}, para marcar tu llegada y salida entra a ${typeof window !== "undefined" ? window.location.origin : ""}/marcar\nUsuario: ${listo.usuario}\nContraseña: ${listo.password}`
    : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-brand-latte-border shadow-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg font-bold text-brand-espresso flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-brand-terracotta" />
            {tieneCuenta ? "Cambiar contraseña" : "Crear usuario"}
          </h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-brand-espresso/60 hover:bg-brand-latte" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-brand-espresso/70">{empleado.full_name}</p>

        {listo ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm text-emerald-700 font-semibold">
              <CheckCircle2 className="w-4 h-4" /> {tieneCuenta ? "Contraseña cambiada" : "Usuario creado"}
            </p>
            <pre className="p-3 rounded-xl bg-brand-latte/50 text-xs whitespace-pre-wrap text-brand-espresso">{instrucciones}</pre>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(instrucciones);
                setCopiado(true);
              }}
              className="w-full btn-secondary text-sm py-2.5 flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4" /> {copiado ? "Copiado" : "Copiar para enviar por WhatsApp"}
            </button>
            <button type="button" onClick={onClose} className="w-full btn-primary text-sm py-2.5">Listo</button>
          </div>
        ) : (
          <form onSubmit={guardar} className="space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wider text-brand-espresso">
              Usuario
              <input
                value={usuario}
                onChange={(e) => setUsuario(normalizarUsuario(e.target.value))}
                disabled={tieneCuenta}
                required
                minLength={3}
                className="mt-1 w-full p-2.5 rounded-lg border border-brand-latte-border text-sm normal-case font-normal disabled:bg-brand-latte/40"
              />
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wider text-brand-espresso">
              {tieneCuenta ? "Nueva contraseña" : "Contraseña"}
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={4}
                placeholder="Mínimo 4 caracteres"
                autoComplete="new-password"
                className="mt-1 w-full p-2.5 rounded-lg border border-brand-latte-border text-sm normal-case font-normal"
              />
            </label>
            {error && <p className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">{error}</p>}
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="flex-1 btn-secondary text-sm py-2.5">Cancelar</button>
              <button type="submit" disabled={guardando} className="flex-1 btn-primary text-sm py-2.5 flex items-center justify-center gap-2">
                {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
                Guardar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
