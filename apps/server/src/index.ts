export default {
  async fetch(): Promise<Response> {
    return Response.json({ codigo: 'noEncontrado', mensaje: 'Ruta desconocida.' }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
