"use client";

import { createContext, useContext } from "react";

// The storage folder for the signed-in person's design files: "redial" for
// staff (Redial's own), "ws/<workspace id>" for everyone else. Set once by the
// Design layout so browser uploads land in the right folder.

const DesignFolder = createContext("redial");

export function DesignFolderProvider({ prefix, children }: { prefix: string; children: React.ReactNode }) {
  return <DesignFolder.Provider value={prefix}>{children}</DesignFolder.Provider>;
}

export const useDesignFolder = () => useContext(DesignFolder);
