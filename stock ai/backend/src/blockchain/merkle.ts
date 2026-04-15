import crypto from 'crypto';

/**
 * MerkleTree implementation for PROOF blockchain ledger
 * NO cryptocurrency involved - pure cryptographic audit trail
 */
export class MerkleTree {
  private tree: string[][];
  private leaves: string[];

  constructor(leaves: string[]) {
    this.leaves = leaves;
    this.tree = [];
  }

  /**
   * SHA-256 hash function
   */
  static hash(data: string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  /**
   * Build Merkle tree bottom-up with double hashing
   */
  buildTree(): void {
    if (this.leaves.length === 0) {
      throw new Error('Cannot build tree with empty leaves');
    }

    // Double hash each leaf
    let level = this.leaves.map(leaf => MerkleTree.hash(MerkleTree.hash(leaf)));
    this.tree = [level];

    // Build tree upward
    while (level.length > 1) {
      const nextLevel: string[] = [];
      
      for (let i = 0; i < level.length; i += 2) {
        const left = level[i];
        const right = level[i + 1] || left; // If odd, duplicate last element
        const combined = left + right;
        nextLevel.push(MerkleTree.hash(MerkleTree.hash(combined)));
      }
      
      level = nextLevel;
      this.tree.push(level);
    }
  }

  /**
   * Get the Merkle root hash
   */
  getRoot(): string {
    if (this.tree.length === 0) {
      this.buildTree();
    }
    return this.tree[this.tree.length - 1][0];
  }

  /**
   * Verify if a leaf is part of the tree
   */
  verify(leaf: string): boolean {
    const leafHash = MerkleTree.hash(MerkleTree.hash(leaf));
    
    // Find the leaf in the first level
    const leafIndex = this.tree[0].indexOf(leafHash);
    if (leafIndex === -1) {
      return false;
    }

    // Verify by climbing the tree
    let currentHash = leafHash;
    let currentIndex = leafIndex;

    for (let level = 0; level < this.tree.length - 1; level++) {
      const isLeft = currentIndex % 2 === 0;
      const siblingIndex = isLeft ? currentIndex + 1 : currentIndex - 1;
      const siblingHash = this.tree[level][siblingIndex] || currentHash;
      
      const combined = isLeft ? currentHash + siblingHash : siblingHash + currentHash;
      currentHash = MerkleTree.hash(MerkleTree.hash(combined));
      currentIndex = Math.floor(currentIndex / 2);
    }

    return currentHash === this.getRoot();
  }

  /**
   * Get proof for a specific leaf (for external verification)
   */
  getProof(leaf: string): string[] {
    const leafHash = MerkleTree.hash(MerkleTree.hash(leaf));
    const leafIndex = this.tree[0].indexOf(leafHash);
    
    if (leafIndex === -1) {
      throw new Error('Leaf not found in tree');
    }

    const proof: string[] = [];
    let currentIndex = leafIndex;

    for (let level = 0; level < this.tree.length - 1; level++) {
      const isLeft = currentIndex % 2 === 0;
      const siblingIndex = isLeft ? currentIndex + 1 : currentIndex - 1;
      const siblingHash = this.tree[level][siblingIndex] || leafHash;
      
      proof.push({
        position: isLeft ? 'right' : 'left',
        hash: siblingHash
      } as any);
      
      currentIndex = Math.floor(currentIndex / 2);
    }

    return proof;
  }
}
