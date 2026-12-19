package com.omegax.ai.memory.semantic

import androidx.room.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.min
import kotlin.math.sqrt

/**
 * OMEGAX Android Room Vector Semantic Memory Module
 *
 * Implements relational Room entities for memory records and packed FloatArray embeddings,
 * a lightweight on-device deterministic 128-dimensional bilingual embedding model (matching
 * OMEGAX's runtime vector space, with an optional TFLite/ONNX delegate interface), and a
 * pre-filtered cosine similarity search DAO/Repository for retrieving past context and
 * user preferences offline with zero cloud latency.
 */

@Entity(tableName = "memory_records")
data class MemoryRecordEntity(
    @PrimaryKey val id: String,
    val layer: String,          // short_term | long_term | project | knowledge | episodic
    val category: String,       // preference | instruction | project | decision | knowledge | ongoing_task | summary | correction
    val projectId: String?,
    val title: String,
    val content: String,
    val tagsCsv: String,
    val importance: Int,
    val approved: Boolean,
    val encrypted: Boolean,
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(
    tableName = "memory_vectors",
    foreignKeys = [
        ForeignKey(
            entity = MemoryRecordEntity::class,
            parentColumns = ["id"],
            childColumns = ["memoryId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [
        Index(value = ["memoryId"], unique = true),
        Index(value = ["layer", "category"]),
        Index(value = ["approved", "encrypted"])
    ]
)
data class MemoryVectorEntity(
    @PrimaryKey val memoryId: String,
    val layer: String,
    val category: String,
    val projectId: String?,
    val importance: Int,
    val approved: Boolean,
    val encrypted: Boolean,
    val embeddingModel: String,
    val embeddingDim: Int,
    val embeddingBlob: ByteArray,
    val indexedAt: Long
)

data class MemoryVectorCandidate(
    @Embedded val record: MemoryRecordEntity,
    @ColumnInfo(name = "embeddingBlob") val embeddingBlob: ByteArray,
    @ColumnInfo(name = "embeddingDim") val embeddingDim: Int,
    @ColumnInfo(name = "embeddingModel") val embeddingModel: String
)

class VectorBlobConverters {
    @TypeConverter
    fun floatArrayToBytes(vector: FloatArray?): ByteArray {
        if (vector == null || vector.isEmpty()) return ByteArray(0)
        val buffer = ByteBuffer.allocate(vector.size * 4).order(ByteOrder.LITTLE_ENDIAN)
        for (v in vector) buffer.putFloat(v)
        return buffer.array()
    }

    @TypeConverter
    fun bytesToFloatArray(bytes: ByteArray?): FloatArray {
        if (bytes == null || bytes.size < 4) return FloatArray(0)
        val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        val count = bytes.size / 4
        return FloatArray(count) { buffer.getFloat() }
    }
}

@Dao
interface MemorySemanticDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRecord(record: MemoryRecordEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertVector(vector: MemoryVectorEntity)

    @Transaction
    suspend fun upsertMemoryWithVector(record: MemoryRecordEntity, vector: MemoryVectorEntity?) {
        upsertRecord(record)
        if (vector != null && !record.encrypted) {
            upsertVector(vector)
        } else if (record.encrypted) {
            deleteVector(record.id)
        }
    }

    @Query("DELETE FROM memory_vectors WHERE memoryId = :memoryId")
    suspend fun deleteVector(memoryId: String)

    @Query("DELETE FROM memory_records WHERE id = :memoryId")
    suspend fun deleteMemoryById(memoryId: String)

    @Query("DELETE FROM memory_records")
    suspend fun clearAllMemories()

    @Query("SELECT * FROM memory_records ORDER BY updatedAt DESC")
    fun observeAllRecords(): Flow<List<MemoryRecordEntity>>

    @Query("SELECT * FROM memory_records WHERE layer = :layer ORDER BY importance DESC, updatedAt DESC")
    fun observeRecordsByLayer(layer: String): Flow<List<MemoryRecordEntity>>

    @Query(
        """
        SELECT * FROM memory_records
        WHERE approved = 1
          AND (title LIKE '%' || :query || '%' OR content LIKE '%' || :query || '%' OR tagsCsv LIKE '%' || :query || '%')
        ORDER BY importance DESC, updatedAt DESC
        LIMIT :limit
        """
    )
    suspend fun searchMemoriesByText(query: String, limit: Int = 20): List<MemoryRecordEntity>

    @Query("UPDATE memory_records SET approved = :approved, updatedAt = :updatedAt WHERE id = :memoryId")
    suspend fun updateMemoryApproval(memoryId: String, approved: Boolean, updatedAt: Long)

    @Query(
        """
        SELECT r.*, v.embeddingBlob, v.embeddingDim, v.embeddingModel
        FROM memory_records r
        INNER JOIN memory_vectors v ON r.id = v.memoryId
        WHERE r.approved = 1
          AND r.encrypted = 0
          AND (:projectId IS NULL OR r.projectId IS NULL OR r.projectId = :projectId)
          AND (:layer IS NULL OR r.layer = :layer)
        ORDER BY r.importance DESC, r.updatedAt DESC
        LIMIT :maxCandidates
        """
    )
    suspend fun loadVectorCandidates(
        projectId: String? = null,
        layer: String? = null,
        maxCandidates: Int = 300
    ): List<MemoryVectorCandidate>

    @Query("SELECT COUNT(*) FROM memory_vectors")
    suspend fun countIndexedVectors(): Int
}

/**
 * Legacy v1 RoomDatabase kept for schema migration reference.
 * Production persistence uses [com.omegax.ai.data.local.OmegaxEncryptedDatabase] backed by SQLCipher.
 */
@Database(
    entities = [MemoryRecordEntity::class, MemoryVectorEntity::class],
    version = 1,
    exportSchema = true
)
@TypeConverters(VectorBlobConverters::class)
abstract class OmegaxMemoryRoomDatabase : RoomDatabase() {
    abstract fun memorySemanticDao(): MemorySemanticDao
}

interface LightweightEmbedder {
    val modelId: String
    val dimension: Int
    fun embed(text: String, category: String? = null, layer: String? = null): FloatArray
}

/**
 * Zero-dependency 128-dimensional on-device bilingual semantic embedder.
 * Combines concept-cluster projections, signed unigram/bigram hashing, and character 3-grams.
 * Can be swapped cleanly with a TFLite MiniLM/Gemma-Embedding delegate implementing LightweightEmbedder.
 */
class OmegaxLightweightEmbedder : LightweightEmbedder {
    override val modelId: String = "omegax-lite-embed-v1"
    override val dimension: Int = 128

    private val conceptClusters: Map<Int, List<String>> = mapOf(
        0 to listOf("language", "hindi", "hinglish", "english", "bhasha", "speak", "reply", "tone"),
        1 to listOf("prefer", "preference", "preferences", "pasand", "always", "style", "concise", "habit"),
        2 to listOf("android", "kotlin", "compose", "jetpack", "room", "sqlite", "dao", "mvvm", "keystore"),
        3 to listOf("memory", "context", "past", "remember", "yaad", "history", "recall", "semantic", "vector"),
        4 to listOf("security", "privacy", "encrypt", "aes", "password", "secret", "token", "permission", "audit"),
        5 to listOf("architecture", "backend", "frontend", "server", "api", "database", "schema", "clean")
    )

    override fun embed(text: String, category: String?, layer: String?): FloatArray {
        val vec = FloatArray(dimension)
        val lower = text.lowercase()
        val tokens = lower
            .replace(Regex("[^\\p{L}\\p{N}\\s]"), " ")
            .split(Regex("\\s+"))
            .filter { it.length > 1 }

        for ((dim, keywords) in conceptClusters) {
            var strength = 0f
            for (kw in keywords) {
                if (tokens.contains(kw)) strength += 1.4f
                else if (kw.length >= 5 && lower.contains(kw)) strength += 0.9f
            }
            if (strength > 0f) vec[dim] += min(3.5f, strength)
        }

        if (category == "preference" || category == "instruction") {
            vec[1] += 1.2f
            vec[16] += 1.0f
        }
        if (layer == "episodic" || category == "correction" || category == "summary") {
            vec[3] += 0.9f
            vec[18] += 1.0f
        }

        for (i in tokens.indices) {
            val tok = tokens[i]
            val b = 32 + (fnv1a(tok, 2166136261u).mod(64))
            val sign = if ((fnv1a(tok, 1469598103u) and 1u) == 0u) 1f else -1f
            vec[b] += sign
        }

        for (tok in tokens) {
            val padded = "_${tok}_"
            for (i in 0..padded.length - 3) {
                val tri = padded.substring(i, i + 3)
                val b = 96 + (fnv1a(tri, 2654435761u).mod(32))
                val sign = if ((fnv1a(tri, 2246822519u) and 1u) == 0u) 1f else -1f
                vec[b] += sign * 0.45f
            }
        }

        return l2Normalize(vec)
    }

    private fun fnv1a(input: String, seed: UInt): UInt {
        var h = seed
        for (ch in input) {
            h = h xor ch.code.toUInt()
            h *= 16777619u
        }
        return h
    }

    private fun l2Normalize(vec: FloatArray): FloatArray {
        var normSq = 0.0
        for (v in vec) normSq += v * v
        val norm = sqrt(normSq).toFloat()
        if (norm <= 1e-6f) return vec
        return FloatArray(vec.size) { i -> vec[i] / norm }
    }
}

data class SemanticSearchHit(
    val record: MemoryRecordEntity,
    val score: Float,
    val semanticSimilarity: Float
)

class RoomSemanticSearchRepository(
    private val dao: MemorySemanticDao,
    private val embedder: LightweightEmbedder = OmegaxLightweightEmbedder(),
    private val converters: VectorBlobConverters = VectorBlobConverters()
) {
    suspend fun saveAndIndexMemory(record: MemoryRecordEntity) = withContext(Dispatchers.IO) {
        val vectorEntity = if (!record.encrypted) {
            val vec = embedder.embed("${record.title} ${record.content} ${record.tagsCsv}", record.category, record.layer)
            MemoryVectorEntity(
                memoryId = record.id,
                layer = record.layer,
                category = record.category,
                projectId = record.projectId,
                importance = record.importance,
                approved = record.approved,
                encrypted = false,
                embeddingModel = embedder.modelId,
                embeddingDim = embedder.dimension,
                embeddingBlob = converters.floatArrayToBytes(vec),
                indexedAt = System.currentTimeMillis()
            )
        } else null

        dao.upsertMemoryWithVector(record, vectorEntity)
    }

    suspend fun retrieveRelevantContextAndPreferences(
        query: String,
        projectId: String? = null,
        layer: String? = null,
        limit: Int = 5
    ): List<SemanticSearchHit> = withContext(Dispatchers.IO) {
        val queryVec = embedder.embed(query)
        val candidates = dao.loadVectorCandidates(projectId = projectId, layer = layer)
        val isPrefOrContextQuery = Regex(
            "(prefer|preference|pasand|language|past|remember|context|history|decision|yaad)",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(query)

        candidates.mapNotNull { candidate ->
            val vec = converters.bytesToFloatArray(candidate.embeddingBlob)
            val sim = cosineSimilarity(queryVec, vec)
            val importanceBoost = (candidate.record.importance - 1) * 0.04f
            val prefBoost = if (
                isPrefOrContextQuery &&
                (candidate.record.category == "preference" || candidate.record.layer == "episodic")
            ) 0.08f else 0f
            val totalScore = sim * 0.75f + importanceBoost + prefBoost

            if (sim >= 0.16f || (candidate.record.category == "preference" && candidate.record.importance >= 4)) {
                SemanticSearchHit(candidate.record, totalScore, sim)
            } else null
        }
            .sortedByDescending { it.score }
            .take(limit)
    }

    private fun cosineSimilarity(a: FloatArray, b: FloatArray): Float {
        if (a.isEmpty() || a.size != b.size) return 0f
        var dot = 0f
        var normA = 0f
        var normB = 0f
        for (i in a.indices) {
            dot += a[i] * b[i]
            normA += a[i] * a[i]
            normB += b[i] * b[i]
        }
        val denom = sqrt(normA) * sqrt(normB)
        return if (denom == 0f) 0f else dot / denom
    }
}
