import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import businessRouter from "./business";
import storageRouter from "./storage";
import { requireAuthenticated } from "../middlewares/authMiddleware";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(requireAuthenticated);
router.use(businessRouter);
router.use(storageRouter);

export default router;
