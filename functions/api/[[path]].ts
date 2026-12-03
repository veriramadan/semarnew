import type { Env } from '../lib/config.ts';
import { handleApi } from '../lib/api.ts';

export const onRequest: PagesFunction<Env> = async ({ request, env, params }) => {
  return handleApi(request, env, params.path);
};
