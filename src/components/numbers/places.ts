// Popular places for the number picker. Alaska, Maine, New Hampshire and DC are
// left out: Twilio had no numbers with texting there (checked Dec 2026). A chip searches
// its area code (and its city when given); if that area code has run out, the
// search shows other numbers in the same state.
export type Place = { label: string; area: string; state: string; city?: string };

const places = (list: string): Place[] => list.split(" | ").map((x) => {
  const [label, state, area] = x.split("/");
  return { label, state, area };
});

export const REGIONS: { name: string; places: Place[] }[] = [
  { name: "Arizona", places: places("Phoenix/AZ/602 | East Valley/AZ/480 | West Valley/AZ/623 | Tucson/AZ/520 | Flagstaff/AZ/928") },
  { name: "Pacific & Mountain West", places: [
    ...places("Seattle/WA/206 | Tacoma/WA/253 | Bellevue & Everett/WA/425"),
    { label: "Vancouver, WA", state: "WA", area: "360", city: "Vancouver" },
    ...places("Spokane/WA/509 | Portland/OR/503 | Eugene/OR/541 | Boise/ID/208 | Billings, MT/MT/406 | Cheyenne/WY/307 | Honolulu/HI/808"),
  ] },
  { name: "California", places: places("Los Angeles/CA/213 | Long Beach/CA/562 | Orange County/CA/714 | Riverside/CA/951 | San Diego/CA/619 | Fresno/CA/559 | Bakersfield/CA/661 | Sacramento/CA/916 | San Francisco/CA/415 | Oakland/CA/510 | San Jose/CA/408") },
  { name: "Southwest", places: places("Las Vegas/NV/702 | Reno/NV/775 | Salt Lake City/UT/801 | Denver/CO/303 | Colorado Springs/CO/719 | Fort Collins/CO/970 | Albuquerque/NM/505 | Las Cruces/NM/575") },
  { name: "Texas & South Central", places: places("Dallas/TX/214 | Fort Worth/TX/817 | Houston/TX/713 | Austin/TX/512 | San Antonio/TX/210 | El Paso/TX/915 | Oklahoma City/OK/405 | Tulsa/OK/918 | Little Rock/AR/501 | New Orleans/LA/504 | Baton Rouge/LA/225") },
  { name: "Midwest", places: places("Chicago/IL/312 | Springfield, IL/IL/217 | Detroit/MI/313 | Grand Rapids/MI/616 | Columbus/OH/614 | Cleveland/OH/216 | Cincinnati/OH/513 | Indianapolis/IN/317 | Milwaukee/WI/414 | Madison/WI/608 | Minneapolis/MN/612 | St. Paul/MN/651") },
  { name: "Plains", places: places("Kansas City/MO/816 | St. Louis/MO/314 | Wichita/KS/316 | Omaha/NE/402 | Des Moines/IA/515 | Sioux Falls/SD/605 | Fargo/ND/701") },
  { name: "Southeast", places: places("Atlanta/GA/404 | Savannah/GA/912 | Charlotte/NC/704 | Raleigh/NC/919 | Charleston, SC/SC/843 | Columbia, SC/SC/803 | Nashville/TN/615 | Memphis/TN/901 | Louisville/KY/502 | Lexington/KY/859 | Birmingham/AL/205 | Huntsville/AL/256 | Jackson, MS/MS/601") },
  { name: "Florida", places: places("Miami/FL/305 | Fort Lauderdale/FL/954 | West Palm Beach/FL/561 | Orlando/FL/407 | Tampa/FL/813 | Jacksonville/FL/904 | Fort Myers/FL/239 | Tallahassee/FL/850") },
  { name: "Mid-Atlantic", places: places("Philadelphia/PA/215 | Pittsburgh/PA/412 | Baltimore/MD/410 | Richmond/VA/804 | Virginia Beach/VA/757 | Northern Virginia/VA/703 | Charleston, WV/WV/304 | Wilmington, DE/DE/302 | Newark/NJ/973 | Jersey City/NJ/201") },
  { name: "Northeast", places: places("New York/NY/212 | Brooklyn & Queens/NY/718 | Long Island/NY/516 | Buffalo/NY/716 | Albany/NY/518 | Boston/MA/617 | Worcester/MA/508 | Hartford/CT/860 | New Haven/CT/203 | Providence/RI/401 | Burlington, VT/VT/802") },
];

// For the "Any state" picker.
export const STATE_NAMES: [string, string][] = [
  ["AL", "Alabama"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"],
  ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"],
  ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"],
  ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NJ", "New Jersey"], ["NM", "New Mexico"],
  ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"],
  ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"],
  ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
];
