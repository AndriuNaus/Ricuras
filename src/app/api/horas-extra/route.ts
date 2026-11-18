import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin, authErrorResponse } from "@/lib/auth";

/**
 * GET /api/horas-extra?estado=pendiente|aprobada|rechazada&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Lista de horas extra para la supervisora. Sin "estado" devuelve todas.
 */
export async function GET(request: Request) {
  const { supabase, error } = await requireAdmin();
  if (error) return authErrorResponse(error);

  const url = new URL(request.url);
  const estado = url.searchParams.get("estado");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  let query = supabase
    .from("overtime_requests")
    .select("*, employees(full_name, position)")
    .order("work_date", { ascending: false });
  if (estado && ["pendiente", "aprobada", "rechazada"].includes(estado)) query = query.eq("status", estado);
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) query = query.gte("work_date", from);
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) query = query.lte("work_date", to);

  const { data, error: dbError } = await query.limit(500);
  if (dbError) {
    console.error("DB error:", dbError);
    return NextResponse.json({ error: "No se pudieron cargar las horas extra." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}

const revisarSchema = z.object({
  id: z.string().uuid(),
  estado: z.enum(["aprobada", "rechazada"]),
  nota: z.string().trim().max(300).optional().nullable(),
});

/** PATCH /api/horas-extra  { id, estado, nota } → la supervisora acepta o rechaza. */
export async function PATCH(request: Request) {
  const { supabase, error, userId } = await requireAdmin();
  if (error) return authErrorResponse(error);

  const parsed = revisarSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

  const { id, estado, nota } = parsed.data;
  const { data, error: dbError } = await supabase
    .from("overtime_requests")
    .update({
      status: estado,
      review_note: nota || null,
      reviewed_by: userId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*, employees(full_name, position)")
    .single();
  if (dbError) {
    console.error("DB error:", dbError);
    return NextResponse.json({ error: "No se pudo guardar la decisión." }, { status: 500 });
  }
  return NextResponse.json({ data });
}
