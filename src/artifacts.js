import { mkdir, writeFile, rename, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

const extensions = { invoice: "pdf", csv: "csv", image: "png" };
export function artifactPath(id, type) {
  if (!/^[a-zA-Z0-9-]+$/.test(id) || !Object.hasOwn(extensions, type))
    throw Error("Invalid artifact");
  return resolve(
    process.env.ARTIFACT_DIR || "./artifacts",
    `${id}.${extensions[type]}`,
  );
}
export async function generateArtifact(type, payload, id) {
  const target = artifactPath(id, type);
  await mkdir(resolve(target, ".."), { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    if (type === "invoice") {
      const { default: PDFDocument } = await import("pdfkit");
      const doc = new PDFDocument({ margin: 50 });
      const chunks = [];
      const finished = new Promise((ok, fail) => {
        doc.on("data", (c) => chunks.push(c));
        doc.on("end", ok);
        doc.on("error", fail);
      });
      doc.fontSize(22).text("Invoice");
      doc.fontSize(12).text(`Customer: ${payload.customer}`).moveDown();
      let total = 0;
      for (const item of payload.items) {
        const cents = item.quantity * item.unitPriceCents;
        total += cents;
        doc.text(
          `${item.name} | ${item.quantity} x INR ${(item.unitPriceCents / 100).toFixed(2)} = INR ${(cents / 100).toFixed(2)}`,
        );
      }
      doc.moveDown().text(`Total: INR ${(total / 100).toFixed(2)}`);
      doc.end();
      await finished;
      await writeFile(temp, Buffer.concat(chunks));
    } else if (type === "csv") {
      const cell = (value) => '"' + String(value).replace(/"/g, '""') + '"';
      const safe = (value) =>
        /^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value)
          ? "'" + value
          : value;
      const rows = payload.rows.map((r) =>
        [
          safe(r.product),
          r.quantity,
          (r.unitPriceCents / 100).toFixed(2),
          ((r.quantity * r.unitPriceCents) / 100).toFixed(2),
        ]
          .map(cell)
          .join(","),
      );
      await writeFile(
        temp,
        ["product,quantity,unit_price_inr,total_inr", ...rows].join("\r\n") +
          "\r\n",
      );
    } else {
      const { default: sharp } = await import("sharp");
      await sharp(Buffer.from(payload.base64, "base64"), {
        limitInputPixels: 16000000,
      })
        .resize({
          width: payload.width,
          height: payload.height,
          fit: "inside",
          withoutEnlargement: true,
        })
        .png({ compressionLevel: 9 })
        .toFile(temp);
    }
    await rename(temp, target);
    return { artifact: true, filename: `${id}.${extensions[type]}` };
  } finally {
    await unlink(temp).catch(() => {});
  }
}
