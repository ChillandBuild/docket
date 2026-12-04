# ENSv2 Sepolia ABIs: where they came from

Copied 2026-12-04 from the team's earlier `rw-checks/abi/` folder. Each file is `{ address, abi }`.

- **Addresses:** every `address` field matches the official ENSv2 Sepolia table at
  https://docs.ens.domains/learn/deployments (checked 2026-12-04; each address has contract code on Sepolia).
  The same addresses are pinned in CLAUDE.md.
- **ABIs:** origin not recorded (no commit or package). The functions Check 5 calls were matched against
  the ENSv2 docs (docs.ens.domains/ensv2/*): `register`, `setSubregistry`, `getSubregistry`, `getStatus`,
  `hasRoles`, `deployProxy` + `ProxyDeployed`, `initialize`, `setText`, `hasRootRoles`, `isAvailable`.
- **Role numbers** are not in the ABIs. Check 5 uses the values from the ENSv2 docs:
  ROLE_REGISTRAR = 1, ROLE_SET_SUBREGISTRY = 1<<20, ROLE_SET_TEXT = 1<<4, all roles = 0x1111…1111.
- If a call reverts with an unknown selector, fetch the ABI from the verified contract on Sepolia Etherscan
  and replace the file.
