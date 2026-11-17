import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { authMiddleware } from "./middlewares/authMiddleware";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(authMiddleware);

app.use("/api", router);

app.use((error: Error & { status?: number; code?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = error.status ?? (error.code === "23505" ? 409 : error.code === "23503" ? 422 : 500);
  const message = status === 409
    ? "Já existe um registro com esses dados."
    : status === 422
      ? "Não foi possível salvar porque há dados relacionados inválidos."
      : status < 500
        ? error.message
        : "Não foi possível concluir a solicitação.";
  if (status >= 500) logger.error({ errorName: error.name, code: error.code }, "API request failed");
  res.status(status).json({ error: message });
});

export default app;
