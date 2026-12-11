// Carrier marks from Simple Icons (simpleicons.org, CC0), drawn on a 24×24
// grid. Only these three carriers are in the set; the others show their name.
export const CARRIER_MARKS: Record<string, { d: string; color: string }> = {
  tmobile: {
    color: "#E20074",
    d: "M6.722 15.84h-4.8v-4.8h4.791v4.8zM1.922 0v8.16H3.36v-.236c0-3.844 2.159-6.24 6.239-6.24h.237v17.279c0 2.396-.957 3.36-3.36 3.36h-.72V24h12.478v-1.676h-.72c-2.395 0-3.36-.957-3.36-3.361V1.676h.237c4.08 0 6.239 2.396 6.239 6.24v.236h1.439V0Zm15.356 15.84h4.8v-4.8h-4.791v4.8z",
  },
  verizon: { color: "#CD040B", d: "M18.302 0H22v.003L10.674 24H7.662L2 12h3.727l3.449 7.337z" },
  spectrum: {
    color: "#0099D8",
    d: "M0 10.2A1.8 1.8 0 001.8 12h1.8a8.4 8.4 0 018.4 8.4v1.8a1.8 1.8 0 001.8 1.8h8.4a1.8 1.8 0 001.8-1.8v-1.8C24 9.133 14.867 0 3.6 0H1.8A1.8 1.8 0 000 1.8v8.4z",
  },
};
