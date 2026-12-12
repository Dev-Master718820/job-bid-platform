import { z } from "zod";
import type { EndpointInfo } from "../controllers/endpoints.js";
import { componentSchema, payloadSchemas, responseBody } from "./responses.js";

const json = (schema: object) => ({ "application/json": { schema } });
const errorResponse = {
  description: "Standard error response",
  content: json({ $ref: "#/components/schemas/Error" }),
};

function parameters(schema: z.ZodType | undefined, location: "path" | "query") {
  if (!schema) return [];
  const converted = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "output",
  });
  if (
    !("properties" in converted) ||
    typeof converted.properties !== "object" ||
    !converted.properties
  )
    return [];
  return Object.entries(converted.properties).map(([name, definition]) => ({
    name,
    in: location,
    required: location === "path",
    schema: definition,
  }));
}

export function openApi(endpoints: EndpointInfo[]) {
  const schemas = Object.fromEntries(
    Object.entries(payloadSchemas).map(([name, schema]) => [
      name,
      componentSchema(name, schema),
    ]),
  );
  const paths: Record<string, Record<string, unknown>> = {
    "/health": {
      get: {
        tags: ["System"],
        summary: "Service health",
        responses: {
          "200": {
            description: "Healthy",
            content: json({
              type: "object",
              properties: {
                success: { const: true },
                data: {
                  type: "object",
                  properties: { status: { const: "ok" } },
                },
              },
              required: ["success", "data"],
            }),
          },
        },
      },
    },
  };
  for (const endpoint of endpoints) {
    const path = `/api/v1${endpoint.path.replace(/:([A-Za-z]+)/g, "{$1}")}`;
    paths[path] ??= {};
    const status = endpoint.status ?? 200;
    const data = responseBody(
      endpoint.path,
      Boolean(endpoint.paginated) || endpoint.path === "/bid-statuses",
    );
    const properties = {
      success: { const: true },
      data,
      ...(endpoint.paginated && {
        pagination: { $ref: "#/components/schemas/Pagination" },
      }),
    };
    const requestSchema = `Input_${endpoint.method}_${endpoint.path.replace(/[^a-zA-Z0-9]+/g, "_")}`;
    if (endpoint.body)
      schemas[requestSchema] = componentSchema(
        requestSchema,
        endpoint.body,
        "input",
      );
    paths[path][endpoint.method] = {
      tags: [endpoint.tag],
      summary: endpoint.summary,
      description: endpoint.roles
        ? `Active account with role: ${endpoint.roles.join(", ")}.`
        : "Any active application role, subject to row visibility.",
      security: [{ bearerAuth: [] }],
      parameters: [
        ...parameters(endpoint.params, "path"),
        ...parameters(endpoint.query, "query"),
      ],
      ...(endpoint.body && {
        requestBody: {
          required: true,
          content: json({ $ref: `#/components/schemas/${requestSchema}` }),
        },
      }),
      responses: {
        [status]:
          status === 204
            ? { description: "Deleted" }
            : {
                description: "Success",
                content: json({
                  type: "object",
                  required: Object.keys(properties),
                  properties,
                }),
              },
        400: errorResponse,
        401: errorResponse,
        403: errorResponse,
        404: errorResponse,
        409: errorResponse,
        413: errorResponse,
        422: errorResponse,
        429: errorResponse,
        500: errorResponse,
        502: errorResponse,
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: { title: "Job Bid API", version: "1.0.0" },
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "Supabase JWT",
        },
      },
      schemas: {
        ...schemas,
        Pagination: {
          type: "object",
          required: ["page", "limit", "total", "totalPages"],
          properties: {
            page: { type: "integer" },
            limit: { type: "integer" },
            total: { type: "integer" },
            totalPages: { type: "integer" },
          },
        },
        Error: {
          type: "object",
          required: ["success", "error"],
          properties: {
            success: { const: false },
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                details: {
                  type: "array",
                  items: {
                    type: "object",
                    required: ["path", "message"],
                    properties: {
                      path: { type: "string" },
                      message: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}
