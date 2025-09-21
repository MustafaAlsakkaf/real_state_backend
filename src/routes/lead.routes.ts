import { Router } from "express";
import { createLead, listLeads } from "../controllers/lead.controller";

const router = Router();

router.get("/", listLeads);
router.post("/", createLead);

export default router;
