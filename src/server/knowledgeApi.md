# Knowledge API Documentation

This document describes the implementation and usage of the knowledge retrieval system.

## Overview

The Knowledge API provides a comprehensive interface for retrieving information from the Pensieve knowledge base using both traditional search and advanced semantic reasoning. It follows the Git-native architecture where all knowledge is derived from Git repositories, with the API providing intelligent access to that knowledge.

## Core Features

### 1. Semantic Retrieval (RAG)
- Combines full-text search, graph relationships, and embedding similarity
- Returns documents with source attribution (commit hashes)  
- Provides structured context for LLM consumption
- Implements document chunking for enhanced retrieval accuracy

### 2. Source Attribution
Every result includes:
- `documentId`: Unique identifier for the source document
- `path`: File path of the source 
- `title`: Document title
- `contentPreview`: Snippet showing relevant content
- `commitHash`: Git commit this knowledge is anchored to
- `relevanceScore`: Confidence score (0.0-1.0)

### 3. Context Assembly
The API builds structured context that includes:
- Chunked document segments
- Relevant source documents
- Index metadata for audit trail

## Usage Examples

### Basic Query
```http
POST /api/knowledge/query
{
  "query": "How does Pensieve handle incremental sync?"
}
```

### Response Structure
```json
{
  "success": true,
  "answer": "Pensieve handles incremental sync by comparing Git changes...",
  "sources": [
    {
      "documentId": "indexing.md",
      "path": "docs/indexing.md",
      "title": "Indexing and Synchronization",
      "contentPreview": "Incremental updates are computed using git diff...",
      "commitHash": "abc123def456...",
      "relevanceScore": 0.95,
      "type": "document"
    }
  ],
  "confidence": 0.92,
  "context": {
    "query": "How does Pensieve handle incremental sync?",
    "chunks": [...],
    "relevantSources": [...],
    "metadata": {...}
  },
  "query": "How does Pensieve handle incremental sync?"
}
```

## Implementation Details

The knowledge service leverages:
1. **IndexerService**: Provides access to the indexing layer
2. **GitService**: Ensures commit-hash anchors for traceability
3. **Document chunking**: For RAG context preparation  
4. **Semantic relevance**: Approximated through multiple search methods in this phase