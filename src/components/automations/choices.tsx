"use client";

import { createContext, useContext } from "react";
import type { Choices } from "@/lib/automations/data";

// What the block pickers can choose from (lines, templates, agents, people…),
// loaded once for the builder.

const EMPTY: Choices = { line: [], emailTemplate: [], agent: [], callTree: [], member: [], automation: [], stage: [], plan: [] };
const Ctx = createContext<Choices>(EMPTY);

export const ChoicesProvider = Ctx.Provider;
export const useChoices = () => useContext(Ctx);
