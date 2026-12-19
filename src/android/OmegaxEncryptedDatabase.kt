package com.omegax.ai.data.local

import android.content.Context
import androidx.room.*
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.omegax.ai.memory.semantic.MemoryRecordEntity
import com.omegax.ai.memory.semantic.MemorySemanticDao
import com.omegax.ai.memory.semantic.MemoryVectorEntity
import com.omegax.ai.memory.semantic.RoomSemanticSearchRepository
import com.omegax.ai.memory.semantic.VectorBlobConverters
import com.omegax.ai.security.OmegaxKeystorePassphraseManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import net.zetetic.database.sqlcipher.SQLiteConnection
import net.zetetic.database.sqlcipher.SQLiteDatabase
import net.zetetic.database.sqlcipher.SQLiteDatabaseHook
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import java.io.File

/**
 * OMEGAX Android Encrypted Local Storage (SQLCipher + Room Database)
 *
 * Persists all OMEGAX long-term memory records, semantic embedding vectors,
 * user preferences, and multi-turn conversation histories inside a single
 * AES-256-CBC + HMAC-SHA512 SQLCipher-encrypted SQLite database with
 * AndroidKeyStore-wrapped passphrases.
 */

// ==================== USER PREFERENCES SCHEMA ====================

@Entity(
    tableName = "user_preferences",
    indices = [Index(value = ["category"])]
)
data class UserPreferenceEntity(
    @PrimaryKey val prefKey: String,
    val category: String,      // language | voice | privacy | model_router | ui | security
    val valueJson: String,     // Typed JSON-encoded preference value
    val valueType: String,     // string | boolean | number | json
    val isSensitive: Boolean,
    val updatedAt: Long
)

data class OmegaxUserPreferences(
    val preferredLanguage: String = "auto",
    val voicePreset: String = "Kore",
    val speechSpeed: Float = 1.0f,
    val memoryRecallEnabled: Boolean = true,
    val memoryAutoSuggest: Boolean = true,
    val webSearchGroundingEnabled: Boolean = true,
    val visionAnalysisEnabled: Boolean = true,
    val autoRoute: Boolean = true,
    val offlineMode: Boolean = false,
    val requireConfirmDestructiveMemory: Boolean = true
)

@Dao
interface UserPreferenceDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPreference(pref: UserPreferenceEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(prefs: List<UserPreferenceEntity>)

    @Query("SELECT * FROM user_preferences WHERE prefKey = :prefKey LIMIT 1")
    suspend fun getPreference(prefKey: String): UserPreferenceEntity?

    @Query("SELECT * FROM user_preferences ORDER BY category ASC, prefKey ASC")
    fun observeAllPreferences(): Flow<List<UserPreferenceEntity>>

    @Query("SELECT * FROM user_preferences WHERE category = :category ORDER BY prefKey ASC")
    fun observePreferencesByCategory(category: String): Flow<List<UserPreferenceEntity>>

    @Query("DELETE FROM user_preferences WHERE prefKey = :prefKey")
    suspend fun deletePreference(prefKey: String)

    @Query("DELETE FROM user_preferences")
    suspend fun clearAllPreferences()
}

// ==================== CONVERSATION HISTORY SCHEMA ====================

@Entity(
    tableName = "conversation_sessions",
    indices = [
        Index(value = ["updatedAt"]),
        Index(value = ["isPinned", "updatedAt"])
    ]
)
data class ConversationSessionEntity(
    @PrimaryKey val id: String,
    val title: String,
    val rollingSummary: String? = null,
    val summarizedUpToCount: Int = 0,
    val detectedLanguage: String = "english",
    val isPinned: Boolean = false,
    val isArchived: Boolean = false,
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(
    tableName = "conversation_messages",
    foreignKeys = [
        ForeignKey(
            entity = ConversationSessionEntity::class,
            parentColumns = ["id"],
            childColumns = ["sessionId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [
        Index(value = ["sessionId", "createdAt"]),
        Index(value = ["createdAt"])
    ]
)
data class ConversationMessageEntity(
    @PrimaryKey val id: String,
    val sessionId: String,
    val role: String, // user | assistant | system
    val content: String,
    val modelUsed: String? = null,
    val detectedLanguage: String? = null,
    val attachmentsJson: String? = null,
    val sourcesJson: String? = null,
    val recalledMemoryIdsCsv: String? = null,
    val latencyMs: Int? = null,
    val tokensUsed: Int? = null,
    val createdAt: Long
)

data class SessionWithMessages(
    @Embedded val session: ConversationSessionEntity,
    @Relation(
        parentColumn = "id",
        entityColumn = "sessionId"
    )
    val messages: List<ConversationMessageEntity>
)

@Dao
interface ConversationHistoryDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSession(session: ConversationSessionEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMessage(message: ConversationMessageEntity)

    @Transaction
    suspend fun appendMessageAndTouchSession(
        message: ConversationMessageEntity,
        updatedTitle: String? = null
    ) {
        insertMessage(message)
        if (!updatedTitle.isNullOrBlank()) {
            updateSessionTitleAndTimestamp(message.sessionId, updatedTitle, message.createdAt)
        } else {
            touchSession(message.sessionId, message.createdAt)
        }
    }

    @Query("UPDATE conversation_sessions SET updatedAt = :updatedAt WHERE id = :sessionId")
    suspend fun touchSession(sessionId: String, updatedAt: Long)

    @Query("UPDATE conversation_sessions SET title = :title, updatedAt = :updatedAt WHERE id = :sessionId")
    suspend fun updateSessionTitleAndTimestamp(sessionId: String, title: String, updatedAt: Long)

    @Query(
        """
        UPDATE conversation_sessions
        SET rollingSummary = :summary, summarizedUpToCount = :count, updatedAt = :updatedAt
        WHERE id = :sessionId
        """
    )
    suspend fun updateRollingSummary(sessionId: String, summary: String, count: Int, updatedAt: Long)

    @Query(
        """
        SELECT * FROM conversation_sessions
        WHERE isArchived = 0
        ORDER BY isPinned DESC, updatedAt DESC
        """
    )
    fun observeActiveSessions(): Flow<List<ConversationSessionEntity>>

    @Transaction
    @Query("SELECT * FROM conversation_sessions WHERE id = :sessionId LIMIT 1")
    fun observeSessionWithMessages(sessionId: String): Flow<SessionWithMessages?>

    @Query("SELECT * FROM conversation_messages WHERE sessionId = :sessionId ORDER BY createdAt ASC")
    fun observeMessagesForSession(sessionId: String): Flow<List<ConversationMessageEntity>>

    @Query(
        """
        SELECT m.* FROM conversation_messages m
        INNER JOIN conversation_sessions s ON s.id = m.sessionId
        WHERE s.isArchived = 0
          AND (m.content LIKE '%' || :query || '%' OR s.title LIKE '%' || :query || '%')
        ORDER BY m.createdAt DESC
        LIMIT :limit
        """
    )
    suspend fun searchConversationMessages(query: String, limit: Int = 30): List<ConversationMessageEntity>

    @Query("DELETE FROM conversation_sessions WHERE id = :sessionId")
    suspend fun deleteSession(sessionId: String)

    @Query("DELETE FROM conversation_messages WHERE createdAt < :cutoffEpochMs")
    suspend fun pruneMessagesOlderThan(cutoffEpochMs: Long): Int

    @Query("DELETE FROM conversation_sessions")
    suspend fun clearAllConversations()
}

// ==================== UNIFIED SQLCIPHER ROOM DATABASE ====================

@Database(
    entities = [
        MemoryRecordEntity::class,
        MemoryVectorEntity::class,
        UserPreferenceEntity::class,
        ConversationSessionEntity::class,
        ConversationMessageEntity::class
    ],
    version = 2,
    exportSchema = true
)
@TypeConverters(VectorBlobConverters::class)
abstract class OmegaxEncryptedDatabase : RoomDatabase() {
    abstract fun memorySemanticDao(): MemorySemanticDao
    abstract fun userPreferenceDao(): UserPreferenceDao
    abstract fun conversationHistoryDao(): ConversationHistoryDao

    companion object {
        const val DATABASE_NAME = "omegax_encrypted_vault.db"

        @Volatile
        private var instance: OmegaxEncryptedDatabase? = null

        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `user_preferences` (
                        `prefKey` TEXT NOT NULL PRIMARY KEY,
                        `category` TEXT NOT NULL,
                        `valueJson` TEXT NOT NULL,
                        `valueType` TEXT NOT NULL,
                        `isSensitive` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_user_preferences_category` ON `user_preferences` (`category`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `conversation_sessions` (
                        `id` TEXT NOT NULL PRIMARY KEY,
                        `title` TEXT NOT NULL,
                        `rollingSummary` TEXT,
                        `summarizedUpToCount` INTEGER NOT NULL DEFAULT 0,
                        `detectedLanguage` TEXT NOT NULL DEFAULT 'english',
                        `isPinned` INTEGER NOT NULL DEFAULT 0,
                        `isArchived` INTEGER NOT NULL DEFAULT 0,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_conversation_sessions_updatedAt` ON `conversation_sessions` (`updatedAt`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_conversation_sessions_isPinned_updatedAt` ON `conversation_sessions` (`isPinned`, `updatedAt`)")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `conversation_messages` (
                        `id` TEXT NOT NULL PRIMARY KEY,
                        `sessionId` TEXT NOT NULL,
                        `role` TEXT NOT NULL,
                        `content` TEXT NOT NULL,
                        `modelUsed` TEXT,
                        `detectedLanguage` TEXT,
                        `attachmentsJson` TEXT,
                        `sourcesJson` TEXT,
                        `recalledMemoryIdsCsv` TEXT,
                        `latencyMs` INTEGER,
                        `tokensUsed` INTEGER,
                        `createdAt` INTEGER NOT NULL,
                        FOREIGN KEY(`sessionId`) REFERENCES `conversation_sessions`(`id`) ON DELETE CASCADE
                    )
                    """.trimIndent()
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_conversation_messages_sessionId_createdAt` ON `conversation_messages` (`sessionId`, `createdAt`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_conversation_messages_createdAt` ON `conversation_messages` (`createdAt`)")
            }
        }

        fun getInstance(
            context: Context,
            passphraseManager: OmegaxKeystorePassphraseManager = OmegaxKeystorePassphraseManager(context)
        ): OmegaxEncryptedDatabase {
            return instance ?: synchronized(this) {
                instance ?: buildEncryptedDatabase(context.applicationContext, passphraseManager).also {
                    instance = it
                }
            }
        }

        private fun buildEncryptedDatabase(
            appContext: Context,
            passphraseManager: OmegaxKeystorePassphraseManager
        ): OmegaxEncryptedDatabase {
            System.loadLibrary("sqlcipher")

            val passphrase = passphraseManager.getOrCreateDatabasePassphrase()
            migratePlaintextDatabaseIfNeeded(appContext, DATABASE_NAME, passphrase)

            val sqlCipherHook = object : SQLiteDatabaseHook {
                override fun preKey(connection: SQLiteConnection) {
                    // SQLCipher 4 defaults: AES-256-CBC, PBKDF2-HMAC-SHA512, 256k KDF iterations
                }

                override fun postKey(connection: SQLiteConnection) {
                    connection.execute("PRAGMA cipher_page_size = 4096;", null, null)
                    connection.execute("PRAGMA kdf_iter = 256000;", null, null)
                    connection.execute("PRAGMA cipher_hmac_algorithm = HMAC_SHA512;", null, null)
                    connection.execute("PRAGMA cipher_kdf_algorithm = PBKDF2_HMAC_SHA512;", null, null)
                    connection.execute("PRAGMA foreign_keys = ON;", null, null)
                }
            }

            // SupportOpenHelperFactory clears the passphrase buffer after opening when clearPassphrase = true
            val factory = SupportOpenHelperFactory(passphrase, sqlCipherHook, true)

            return Room.databaseBuilder(
                appContext,
                OmegaxEncryptedDatabase::class.java,
                DATABASE_NAME
            )
                .openHelperFactory(factory)
                .addMigrations(MIGRATION_1_2)
                .setJournalMode(JournalMode.WRITE_AHEAD_LOGGING)
                .addCallback(object : Callback() {
                    override fun onOpen(db: SupportSQLiteDatabase) {
                        super.onOpen(db)
                        db.execSQL("PRAGMA foreign_keys = ON;")
                    }
                })
                .build()
        }

        /**
         * One-time safe migration if a legacy unencrypted SQLite file exists at [dbName].
         * Exports all tables into a freshly SQLCipher-encrypted database and deletes the plaintext file.
         */
        private fun migratePlaintextDatabaseIfNeeded(
            context: Context,
            dbName: String,
            passphrase: ByteArray
        ) {
            val dbFile: File = context.getDatabasePath(dbName)
            if (!dbFile.exists() || isDatabaseEncrypted(dbFile)) return

            val tempEncrypted = File(dbFile.parentFile, "${dbName}.sqlcipher_tmp")
            if (tempEncrypted.exists()) tempEncrypted.delete()

            val plainDb = SQLiteDatabase.openDatabase(
                dbFile.absolutePath,
                ByteArray(0),
                null,
                SQLiteDatabase.OPEN_READWRITE
            )
            try {
                val hexKey = passphrase.joinToString("") { "%02x".format(it) }
                plainDb.rawExecSQL(
                    "ATTACH DATABASE '${tempEncrypted.absolutePath}' AS encrypted KEY \"x'$hexKey'\";"
                )
                plainDb.rawExecSQL("SELECT sqlcipher_export('encrypted');")
                plainDb.rawExecSQL("DETACH DATABASE encrypted;")
            } finally {
                plainDb.close()
            }

            if (tempEncrypted.exists() && tempEncrypted.length() > 0) {
                dbFile.delete()
                File("${dbFile.absolutePath}-wal").delete()
                File("${dbFile.absolutePath}-shm").delete()
                tempEncrypted.renameTo(dbFile)
            }
        }

        private fun isDatabaseEncrypted(dbFile: File): Boolean {
            if (!dbFile.exists() || dbFile.length() < 16) return true
            val header = ByteArray(16)
            dbFile.inputStream().use { it.read(header) }
            val magic = String(header, Charsets.US_ASCII)
            return !magic.startsWith("SQLite format 3")
        }

        suspend fun wipeEncryptedStorage(
            context: Context,
            passphraseManager: OmegaxKeystorePassphraseManager
        ) = withContext(Dispatchers.IO) {
            synchronized(this@Companion) {
                instance?.close()
                instance = null
            }
            context.applicationContext.deleteDatabase(DATABASE_NAME)
            passphraseManager.wipePassphraseAndMasterKey()
        }
    }
}

// ==================== REPOSITORY FACADES ====================

class EncryptedPreferencesRepository(
    private val dao: UserPreferenceDao,
    private val keystore: OmegaxKeystorePassphraseManager? = null
) {
    fun observePreferences(): Flow<OmegaxUserPreferences> = dao.observeAllPreferences().map { rows ->
        val map = rows.associateBy { it.prefKey }
        fun readVal(key: String): String? {
            val row = map[key] ?: return null
            return if (row.isSensitive && keystore != null) keystore.decryptField(row.valueJson) else row.valueJson
        }
        OmegaxUserPreferences(
            preferredLanguage = readVal("preferredLanguage") ?: "auto",
            voicePreset = readVal("voicePreset") ?: "Kore",
            speechSpeed = readVal("speechSpeed")?.toFloatOrNull() ?: 1.0f,
            memoryRecallEnabled = readVal("memoryRecallEnabled")?.toBooleanStrictOrNull() ?: true,
            memoryAutoSuggest = readVal("memoryAutoSuggest")?.toBooleanStrictOrNull() ?: true,
            webSearchGroundingEnabled = readVal("webSearchGroundingEnabled")?.toBooleanStrictOrNull() ?: true,
            visionAnalysisEnabled = readVal("visionAnalysisEnabled")?.toBooleanStrictOrNull() ?: true,
            autoRoute = readVal("autoRoute")?.toBooleanStrictOrNull() ?: true,
            offlineMode = readVal("offlineMode")?.toBooleanStrictOrNull() ?: false,
            requireConfirmDestructiveMemory =
                readVal("requireConfirmDestructiveMemory")?.toBooleanStrictOrNull() ?: true
        )
    }

    suspend fun savePreferences(prefs: OmegaxUserPreferences) = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val entries = listOf(
            UserPreferenceEntity("preferredLanguage", "language", prefs.preferredLanguage, "string", false, now),
            UserPreferenceEntity("voicePreset", "voice", prefs.voicePreset, "string", false, now),
            UserPreferenceEntity("speechSpeed", "voice", prefs.speechSpeed.toString(), "number", false, now),
            UserPreferenceEntity("memoryRecallEnabled", "privacy", prefs.memoryRecallEnabled.toString(), "boolean", false, now),
            UserPreferenceEntity("memoryAutoSuggest", "privacy", prefs.memoryAutoSuggest.toString(), "boolean", false, now),
            UserPreferenceEntity("webSearchGroundingEnabled", "privacy", prefs.webSearchGroundingEnabled.toString(), "boolean", false, now),
            UserPreferenceEntity("visionAnalysisEnabled", "privacy", prefs.visionAnalysisEnabled.toString(), "boolean", false, now),
            UserPreferenceEntity("autoRoute", "model_router", prefs.autoRoute.toString(), "boolean", false, now),
            UserPreferenceEntity("offlineMode", "model_router", prefs.offlineMode.toString(), "boolean", false, now),
            UserPreferenceEntity("requireConfirmDestructiveMemory", "security", prefs.requireConfirmDestructiveMemory.toString(), "boolean", true, now)
        ).map { entity ->
            if (entity.isSensitive && keystore != null) {
                entity.copy(valueJson = keystore.encryptField(entity.valueJson))
            } else {
                entity
            }
        }
        dao.upsertAll(entries)
    }
}

class EncryptedConversationRepository(
    private val dao: ConversationHistoryDao
) {
    fun observeSessions(): Flow<List<ConversationSessionEntity>> = dao.observeActiveSessions()

    fun observeMessages(sessionId: String): Flow<List<ConversationMessageEntity>> =
        dao.observeMessagesForSession(sessionId)

    suspend fun createSession(session: ConversationSessionEntity) = withContext(Dispatchers.IO) {
        dao.upsertSession(session)
    }

    suspend fun appendMessage(message: ConversationMessageEntity, updatedTitle: String? = null) =
        withContext(Dispatchers.IO) {
            dao.appendMessageAndTouchSession(message, updatedTitle)
        }

    suspend fun searchHistory(query: String, limit: Int = 30): List<ConversationMessageEntity> =
        withContext(Dispatchers.IO) {
            if (query.isBlank()) emptyList() else dao.searchConversationMessages(query.trim(), limit)
        }

    suspend fun deleteSession(sessionId: String) = withContext(Dispatchers.IO) {
        dao.deleteSession(sessionId)
    }

    suspend fun pruneOlderThanDays(days: Int): Int = withContext(Dispatchers.IO) {
        val cutoff = System.currentTimeMillis() - (days.coerceAtLeast(1) * 86_400_000L)
        dao.pruneMessagesOlderThan(cutoff)
    }
}

class OmegaxEncryptedStorageVault(
    context: Context
) {
    val keystoreManager = OmegaxKeystorePassphraseManager(context)
    val database: OmegaxEncryptedDatabase = OmegaxEncryptedDatabase.getInstance(context, keystoreManager)
    val longTermMemory = RoomSemanticSearchRepository(database.memorySemanticDao())
    val userPreferences = EncryptedPreferencesRepository(database.userPreferenceDao(), keystoreManager)
    val conversationHistory = EncryptedConversationRepository(database.conversationHistoryDao())
}
