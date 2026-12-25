import type { Llm } from '../../src/services/llm.js';

/** Answers with whatever `reply` returns for the request's data, checked like a real answer. */
export function fakeLlm(reply: (data: never, system: string) => unknown) {
  const requests: unknown[] = [];
  const llm: Llm = {
    async ask({ data, schema, system }) {
      requests.push(data);
      return schema.parse(await reply(data as never, system)) as never;
    },
  };
  return { llm, requests };
}
