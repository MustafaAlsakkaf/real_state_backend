import { Router } from "express";
import { listUnits, getUnitById } from "../controllers/unit.controller";

const router = Router();

router.get("/", listUnits);
router.get("/:id", getUnitById);

export default router;
