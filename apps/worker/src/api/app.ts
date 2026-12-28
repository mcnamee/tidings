import { Hono } from 'hono';
import type { ApiError, HealthResponse } from '@tidings/shared';
import { createAccountRoutes } from '../auth/account';
import { createMeRoutes } from './me';
import { createTopicRoutes } from './topics';
import { createEmailRoutes } from '../auth/email-signin';
import type { EmailSender } from '../auth/mail';
import { createAuthRoutes, type AuthDeps } from '../auth/routes';
import { systemClock } from '../db';
import { createCountsRoutes, createEntryRoutes } from '../entries/routes';
import { createEventRoutes } from '../events/routes';
import { FetchConfigError, resolveFetchPolicy } from '../fetch';
import {
  createFolderRoutes,
  createSubscriptionRoutes,
  type SubscriptionDeps,
} from '../subscriptions/routes';
import { createImportRoutes } from '../subscriptions/import';
import { createSearchRoutes } from '../search/routes';
import { createHideRuleRoutes } from '../hide/routes';
import { fail } from './respond';
import { apiGuard, securityHeaders, type ApiRateLimiter, type AppEnv } from './security';

export const APP_VERSION = '0.0.0';

export interface AppDeps extends AuthDeps {
  /** Stub for the `API_RL` binding in tests; production uses `env.API_RL`. */
  apiRateLimit: ApiRateLimiter;
  /** TID-053: sends the sign-in email; tests inject a fake, production posts to Resend. */
  sendEmail: EmailSender;
  /** Subscribe and discovery dependencies (TID-013); production uses the real ones. */
  subscriptions: Partial<SubscriptionDeps>;
}

export function createApp(deps?: Partial<AppDeps>): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api');

  // Spec 8.1 and 10.4: Cache-Control, nosniff and CORP on every response. Registered first so it
  // also covers the short-circuits below (DEF-012). No CORS headers are ever added.
  app.use('*', securityHeaders);

  // TID-010 AC6: a misconfigured ALLOW_FETCH_HOSTS makes every request fail loudly.
  app.use('*', async (c, next) => {
    if (c.env) {
      try {
        resolveFetchPolicy(c.env);
      } catch (err) {
        if (!(err instanceof FetchConfigError)) throw err;
        console.error(`configuration error: ${err.message}`);
        return fail(c, 500, 'config_error', 'Server configuration error');
      }
    }
    await next();
  });

  // Session, CSRF and the per-user rate limit (spec 8.1, 10.3, 10.7). Deny by default.
  app.use('*', apiGuard({ clock: deps?.clock ?? systemClock, apiRateLimit: deps?.apiRateLimit }));

  app.route('/auth', createAuthRoutes(deps));
  app.route('/auth', createAccountRoutes({ clock: deps?.clock }));
  app.route('/me', createMeRoutes());
  app.route('/auth/email', createEmailRoutes({ clock: deps?.clock, sendEmail: deps?.sendEmail }));
  app.route('/folders', createFolderRoutes({ clock: deps?.clock }));
  app.route(
    '/subscriptions',
    createSubscriptionRoutes({ clock: deps?.clock, ...deps?.subscriptions }),
  );

  app.route(
    '/import',
    createImportRoutes({ clock: deps?.clock, random: deps?.subscriptions?.random }),
  );
  app.route('/entries', createEntryRoutes({ clock: deps?.clock }));
  app.route('/events', createEventRoutes({ clock: deps?.clock }));
  app.route('/search', createSearchRoutes({ clock: deps?.clock }));
  app.route('/hide-rules', createHideRuleRoutes({ clock: deps?.clock }));
  app.route('/counts', createCountsRoutes());
  app.route('/topics', createTopicRoutes());

  app.get('/health', (c) => {
    const body: HealthResponse = { ok: true, version: APP_VERSION };
    return c.json(body);
  });

  app.notFound((c) => fail(c, 404, 'not_found', 'Not found'));

  app.onError((err, c) => {
    // The exception text stays in the log; the response carries a fixed message (spec 8.1).
    console.error('unhandled error', err);
    const body: ApiError = { error: { code: 'internal', message: 'Internal error' } };
    return c.json(body, 500);
  });

  return app;
}
