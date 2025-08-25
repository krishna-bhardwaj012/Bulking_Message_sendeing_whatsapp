import express from 'express';
import { createServer } from 'http';
import session from 'express-session';
import cors from 'cors';
import { setupRoutes } from './routes';

const app = express();

app.use(
  cors({
    origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: 'your-secret-key-here',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 },
  })
);

const httpServer = createServer(app);
setupRoutes(app, httpServer);

// ✅ Force number so TS picks the (port, host, cb) overload
const PORT: number = Number(process.env.PORT) || 5000;

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[express] Backend server running on port ${PORT}`);
});
