import { Router } from "express";
import {
  listFaqs,
  listFaqTags,
  getFaqById,
  createFaq,
  updateFaq,
  deleteFaq,
} from "../controllers/faq.controller";

const router = Router();

router.get("/", listFaqs);
router.get("/tags", listFaqTags);
router.get("/:id", getFaqById);
router.post("/", createFaq);
router.put("/:id", updateFaq);
router.delete("/:id", deleteFaq);

export default router;
