/** Writes JSON records to HCS topics. Only the house key may submit (the topic submitKey). */
import { Client, PrivateKey, TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";

const MAX_MESSAGE_BYTES = 1024; // one HCS chunk; larger records must be split by the caller

export async function createTopic(client: Client, memo: string, submitKey: PrivateKey): Promise<{ topicId: string; txId: string }> {
  const tx = await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(submitKey.publicKey).execute(client);
  const receipt = await tx.getReceipt(client);
  if (!receipt.topicId) throw new Error(`TopicCreate ${tx.transactionId.toString()} returned no topic id`);
  return { topicId: receipt.topicId.toString(), txId: tx.transactionId.toString() };
}

export async function submitJson(client: Client, topicId: string, record: object): Promise<{ txId: string; sequence: string }> {
  const bytes = Buffer.from(JSON.stringify(record), "utf8");
  if (bytes.length > MAX_MESSAGE_BYTES) throw new Error(`HCS record is ${bytes.length} bytes; the limit is ${MAX_MESSAGE_BYTES}`);
  const tx = await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(bytes).execute(client);
  const receipt = await tx.getReceipt(client);
  if (receipt.topicSequenceNumber == null) throw new Error(`HCS submit ${tx.transactionId.toString()} returned no sequence number`);
  return { txId: tx.transactionId.toString(), sequence: receipt.topicSequenceNumber.toString() };
}
