// Makes realistic clips with Google Veo (Vertex AI) for Shell Key ads.
// Input: a JSON file of shots [{id, prompt, seconds}] and an output folder (default video/out).
// Needs env GCP_TOKEN (from the GitHub sign-in step). No key files are used.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const PROJECT = "project-c3f106a8-e812-48e4-b08", REGION = "us-central1";
const MODELS = ["veo-3.1-fast-generate-001", "veo-3.1-fast-generate-preview", "veo-3.0-fast-generate-001"];
const token = process.env.GCP_TOKEN, shots = JSON.parse(readFileSync(process.argv[2], "utf8"));
const base = (m) => `https://${REGION}-aiplatform.googleapis.com/v1/projects/${PROJECT}/locations/${REGION}/publishers/google/models/${m}`;
const call = async (url, body) => {
  const r = await fetch(url, { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(r.status + " " + t.slice(0, 600)); return JSON.parse(t);
};
const OUT = process.argv[3] || "video/out"; mkdirSync(OUT, { recursive: true });
const report = [];
for (const s of shots) {
  let done = false;
  for (const m of MODELS) {
    try {
      const op = await call(base(m) + ":predictLongRunning", { instances: [{ prompt: s.prompt }],
        parameters: { aspectRatio: "9:16", durationSeconds: s.seconds || 8, resolution: "1080p", generateAudio: true, sampleCount: 1, personGeneration: "allow_adult" } });
      console.log(s.id, "started on", m);
      let res;
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 10000));
        res = await call(base(m) + ":fetchPredictOperation", { operationName: op.name });
        if (res.done) break;
      }
      if (!res?.done) throw new Error("timed out");
      if (res.error) throw new Error(JSON.stringify(res.error));
      const v = res.response?.videos?.[0];
      if (!v?.bytesBase64Encoded) throw new Error("no video returned: " + JSON.stringify(res.response).slice(0, 400));
      writeFileSync(`${OUT}/${s.id}.mp4`, Buffer.from(v.bytesBase64Encoded, "base64"));
      report.push(`${s.id}: OK with ${m}`); done = true; break;
    } catch (e) { console.log(s.id, m, "failed:", e.message); report.push(`${s.id}: ${m} failed: ${e.message.slice(0, 300)}`); }
  }
  if (!done) report.push(`${s.id}: NOT MADE`);
}
writeFileSync(OUT + "/report.txt", report.join("\n") + "\n"); console.log(report.join("\n"));
