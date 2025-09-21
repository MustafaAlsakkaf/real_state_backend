import express from "express";
import cors from "cors";
import morgan from "morgan";

import healthRouter from "./routes/health.routes";
import projectRouter from "./routes/project.routes";
import unitRouter from "./routes/unit.routes";
import leadRouter from "./routes/lead.routes";
import faqRouter from "./routes/faq.routes";
import chatRouter from "./routes/chat.routes";

const app = express();

app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

// routes
app.use("/api/health", healthRouter);
app.use("/api/projects", projectRouter);
app.use("/api/units", unitRouter);
app.use("/api/leads", leadRouter);
app.use("/api/faqs", faqRouter);
app.use("/api/chat", chatRouter);

export default app;
