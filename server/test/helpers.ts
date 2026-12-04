import request from "supertest";
import { createApp } from "../src/app";
import { TEST_PASSWORD } from "./setup";

/** The real Express app, wired exactly like production (minus morgan/rate limits). */
export const app = createApp();

export function testAgent() {
  return request.agent(app);
}

export async function login(
  agent: ReturnType<typeof request.agent>,
  email: string,
  password: string = TEST_PASSWORD,
) {
  const response = await agent.post("/api/auth/login").send({ email, password });
  if (response.status !== 200) {
    throw new Error(
      `login failed for ${email}: ${response.status} ${JSON.stringify(response.body)}`,
    );
  }
  return response;
}
