import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../lib/auth';
import { connectDB } from '../../lib/db';
import { Survey } from '../../models/Survey';

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  await connectDB();
  const docs = await Survey.find(user?.role === 'admin' ? {} : { active: true }).sort({ createdAt: -1 }).lean();
  const surveys = docs.map((survey) => ({
    id: String(survey._id), title: survey.title, description: survey.description, active: survey.active,
    questions: survey.questions.map((q) => ({ id: String(q._id), prompt: q.prompt, type: q.type, options: q.options, required: q.required })),
    myAnswers: user ? survey.responses.find((r) => String(r.userId) === String(user._id))?.answers.map((a) => ({ questionId: String(a.questionId), value: a.value })) || [] : [],
    responses: user?.role === 'admin' ? survey.responses.map((r) => ({ userId: String(r.userId), answers: r.answers.map((a) => ({ questionId: String(a.questionId), value: a.value })) })) : undefined,
    responseCount: survey.responses.length,
  }));
  return Response.json({ isAdmin: user?.role === 'admin', surveys });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Solo administradores pueden crear encuestas.' }, { status: 403 });
  try {
    const body = await request.json();
    const questions = (Array.isArray(body.questions) ? body.questions : []).map((q: any) => ({
      prompt: String(q.prompt || '').trim().slice(0, 300),
      type: ['short', 'long', 'single', 'multiple'].includes(q.type) ? q.type : 'short',
      options: Array.isArray(q.options) ? q.options.map((x: unknown) => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 30) : [],
      required: q.required !== false,
    })).filter((q: any) => q.prompt && (!['single', 'multiple'].includes(q.type) || q.options.length));
    if (!String(body.title || '').trim() || !questions.length) return Response.json({ error: 'Añade un título y al menos una pregunta válida.' }, { status: 400 });
    await connectDB();
    const survey = await Survey.create({ title: String(body.title).trim().slice(0, 120), description: String(body.description || '').trim().slice(0, 500), active: true, questions });
    return Response.json({ id: String(survey._id) }, { status: 201 });
  } catch { return Response.json({ error: 'No se pudo crear la encuesta.' }, { status: 400 }); }
};

export const PUT: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) return Response.json({ error: 'Inicia sesión para responder.' }, { status: 401 });
  try {
    const body = await request.json();
    await connectDB();
    const survey = await Survey.findById(String(body.surveyId || ''));
    if (!survey || (!survey.active && user.role !== 'admin')) return Response.json({ error: 'Encuesta no disponible.' }, { status: 404 });
    const answers = Array.isArray(body.answers) ? body.answers : [];
    const validated = survey.questions.map((q) => {
      const submitted = answers.find((a: any) => String(a.questionId) === String(q._id));
      const values = Array.isArray(submitted?.value) ? submitted.value.map((x: unknown) => String(x).trim().slice(0, 2000)).filter(Boolean) : submitted?.value ? [String(submitted.value).trim().slice(0, 2000)] : [];
      if (q.required && values.length === 0) throw new Error(`Completa: ${q.prompt}`);
      if (q.type === 'short' && values.some((v) => v.length > 200)) throw new Error('Las respuestas cortas admiten hasta 200 caracteres.');
      if (['single', 'multiple'].includes(q.type) && values.some((v) => !q.options.includes(v))) throw new Error('Hay una opción no válida.');
      if (q.type === 'single' && values.length > 1) throw new Error('Elige una sola opción.');
      return { questionId: q._id, value: values };
    });
    const uid = String(user._id);
    survey.responses = survey.responses.filter((r) => String(r.userId) !== uid) as typeof survey.responses;
    survey.responses.push({ userId: user._id, answers: validated, updatedAt: new Date() } as never);
    await survey.save();
    return Response.json({ ok: true });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'No se pudo guardar la respuesta.' }, { status: 400 }); }
};

export const DELETE: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') return Response.json({ error: 'Solo administradores.' }, { status: 403 });
  const id = new URL(request.url).searchParams.get('id');
  await connectDB();
  await Survey.findByIdAndDelete(id);
  return Response.json({ ok: true });
};
