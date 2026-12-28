import { Router } from "express";

import { getFrameDetail, listFrames } from "../controllers/frame.controller.js";

const frameRouter = Router();

frameRouter.get("/", listFrames);
frameRouter.get("/:id", getFrameDetail);

export default frameRouter;
