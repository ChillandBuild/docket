import { keccak256, toHex, type Hex } from "viem";

/** The bytes32 Docket.sol stores a plan under. A re-plan of the same case (crisis step 9) gets a new revision,
 *  so a schedule left over from the old plan can never fire the new one. */
export function onchainCaseId(caseId: string, revision = 0): Hex {
  return keccak256(toHex(`${caseId}#${revision}`));
}
