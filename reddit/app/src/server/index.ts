import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { board } from './routes/board';
import { day } from './routes/day';
import { diagnostics } from './routes/diagnostics';
import { join } from './routes/join';
import { library } from './routes/library';
import { menu } from './routes/menu';
import { run } from './routes/run';
import { scheduler } from './routes/scheduler';
import { settings } from './routes/settings';
import { streak } from './routes/streak';
import { triggers } from './routes/triggers';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/scheduler', scheduler);
internal.route('/triggers', triggers);

app.route('/api', day);
app.route('/api/diagnostics', diagnostics);
app.route('/api', run);
app.route('/api', board);
app.route('/api', streak);
app.route('/api', settings);
app.route('/api', join);
app.route('/api', library);
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
