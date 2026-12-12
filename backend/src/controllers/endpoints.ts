import type { Role } from "@job-bid/shared";
import type { Router } from "express";
import { z } from "zod";
import type { Context } from "../middlewares/access.js";
import { authorize } from "../middlewares/access.js";
import type { Page } from "../repositories/query.js";
import { validate } from "../utils/http.js";

type Method = "get" | "post" | "patch" | "delete";
const empty = z.object({});
type Empty = typeof empty;
type Schema = z.ZodType;

export interface EndpointInfo {
  method: Method;
  path: string;
  summary: string;
  tag: string;
  roles?: readonly Role[];
  status?: 200 | 201 | 204;
  paginated?: boolean;
  params?: Schema;
  query?: Schema;
  body?: Schema;
}

export function endpointBinder(router: Router, registry: EndpointInfo[]) {
  return function register<
    P extends Schema = Empty,
    Q extends Schema = Empty,
    B extends Schema = Empty,
  >(
    options: Omit<EndpointInfo, "params" | "query" | "body"> & {
      params?: P;
      query?: Q;
      body?: B;
    },
    run: (request: {
      context: Context;
      params: z.output<P>;
      query: z.output<Q>;
      body: z.output<B>;
    }) => unknown | PromiseLike<unknown>,
  ) {
    registry.push(options);
    router[options.method](options.path, async (request, response) => {
      const context = response.locals.context;
      authorize(context, options.roles);
      const result = await run({
        context,
        params: validate(
          options.params ?? empty,
          request.params,
        ) as z.output<P>,
        query: validate(options.query ?? empty, request.query) as z.output<Q>,
        body: validate(
          options.body ?? empty,
          request.body ?? {},
        ) as z.output<B>,
      });
      const status = options.status ?? 200;
      if (status === 204) {
        response.status(204).end();
      } else if (options.paginated) {
        const { rows, pagination } = result as Page<unknown>;
        response.status(status).json({ success: true, data: rows, pagination });
      } else {
        response.status(status).json({ success: true, data: result });
      }
    });
  };
}
