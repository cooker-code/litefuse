import { gunzip } from "node:zlib";

import { withMiddlewares } from "@/src/features/public-api/server/withMiddlewares";
import { createAuthedProjectAPIRoute } from "@/src/features/public-api/server/createAuthedProjectAPIRoute";
import { $root } from "@/src/pages/api/public/otel/otlp-proto/generated/root";
import {
  convertOtelLogsToCodexPromptSpans,
  logger,
  markProjectAsOtelUser,
  OtelIngestionProcessor,
} from "@langfuse/shared/src/server";
import { z } from "zod/v4";

export const config = {
  api: {
    bodyParser: false,
  },
};

async function readBody(req: NodeJS.ReadableStream): Promise<Buffer> {
  return await new Promise((resolve, reject) => {
    const data: Buffer[] = [];
    req.on("data", (chunk) => data.push(Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(data)));
    req.on("error", reject);
  });
}

async function decompressIfNeeded(
  body: Buffer,
  contentEncoding?: string | string[],
): Promise<Buffer> {
  if (!contentEncoding?.includes("gzip")) return body;

  return await new Promise((resolve, reject) => {
    gunzip(new Uint8Array(body), (err, result) =>
      err ? reject(err) : resolve(result),
    );
  });
}

function parseResourceLogs(body: Buffer, contentType?: string): any[] {
  const normalizedContentType = contentType?.toLowerCase();
  if (
    !normalizedContentType ||
    (!normalizedContentType.includes("application/json") &&
      !normalizedContentType.includes("application/x-protobuf"))
  ) {
    throw new Error(`Invalid content type: ${normalizedContentType}`);
  }

  if (normalizedContentType.includes("application/x-protobuf")) {
    const parsed =
      $root.opentelemetry.proto.collector.logs.v1.ExportLogsServiceRequest.decode(
        body,
      );
    return (
      $root.opentelemetry.proto.collector.logs.v1.ExportLogsServiceRequest.toObject(
        parsed,
      ).resourceLogs ?? []
    );
  }

  return JSON.parse(body.toString()).resourceLogs ?? [];
}

export default withMiddlewares({
  POST: createAuthedProjectAPIRoute({
    name: "OTel Logs",
    querySchema: z.any(),
    responseSchema: z.any(),
    rateLimitResource: "ingestion",
    fn: async ({ req, res, auth }) => {
      await markProjectAsOtelUser(auth.scope.projectId);

      let body: Buffer;
      try {
        body = await readBody(req);
        body = await decompressIfNeeded(body, req.headers["content-encoding"]);
      } catch (e) {
        logger.error("Failed to read OTel logs request body", e);
        res.status(400);
        return { error: "Failed to read request body" };
      }

      let resourceLogs: any[];
      try {
        resourceLogs = parseResourceLogs(
          body,
          req.headers["content-type"]?.toString(),
        );
      } catch (e) {
        logger.error("Failed to parse OTel logs request body", e);
        res.status(400);
        return { error: "Failed to parse OTel Logs" };
      }

      const { resourceSpans, converted } = convertOtelLogsToCodexPromptSpans({
        projectId: auth.scope.projectId,
        resourceLogs,
      });

      if (resourceSpans.length === 0) {
        return { converted };
      }

      const processor = new OtelIngestionProcessor({
        projectId: auth.scope.projectId,
        publicKey: auth.scope.publicKey,
        orgId: auth.scope.orgId,
        ingestionVersion: "4",
      });

      await processor.publishToOtelIngestionQueue(resourceSpans);

      return { converted };
    },
  }),
});
