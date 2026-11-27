import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { day } from './routes/day';
import { diagnostics } from './routes/diagnostics';
import { menu } from './routes/menu';
import { spike } from './routes/replay';
import { scheduler } from './routes/scheduler';
import { triggers } from './routes/triggers';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/scheduler', scheduler);
internal.route('/triggers', triggers);

app.route('/api', day);
app.route('/api/diagnostics', diagnostics);
app.route('/api/spike', spike); // throwaway: M5 removes it
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
