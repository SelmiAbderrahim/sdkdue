// ---------------------------------------------------------------------------
// register.*: the exception register as a file, CSV or
// PDF. Both read the shared row builder behind GET /api/v1/register
// and are scoped by `ctx.user.id`.
// ---------------------------------------------------------------------------

import { apiRegisterExport } from "@sdkdue/db";
import { exportRegister } from "../../services/register/export-service";
import { protectedProcedure, router } from "../trpc";

export const registerRouter = router({
	exportCsv: protectedProcedure.input(apiRegisterExport).mutation(({ ctx, input }) => exportRegister(ctx.user.id, "csv", input, ctx.t)),
	exportPdf: protectedProcedure.input(apiRegisterExport).mutation(({ ctx, input }) => exportRegister(ctx.user.id, "pdf", input, ctx.t)),
});
