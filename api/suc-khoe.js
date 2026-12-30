// GET /api/suc-khoe — ham Vercel. server.mjs o may cung goi dung ham nay.
import { ungDungMacDinh } from "../src/ung-dung.js";

export default async function handler(req, res) {
  return ungDungMacDinh().xuLySucKhoe(req, res);
}
