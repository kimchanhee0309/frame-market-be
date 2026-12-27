import express from "express";
import cors from "cors";

import { env } from "./config/env.js";

const app = express();

app.use(
  cors({
    origin: env.frontendOrigin,
  }),
);

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

export default app;
